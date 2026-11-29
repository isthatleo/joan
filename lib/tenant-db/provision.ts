import "server-only";

import { Pool } from "pg";

import { normalizeDatabaseUrl } from "./database-url";
import { encryptTenantSecret } from "./registry";
import { createIsolatedTenantDatabase } from "./schema-clone";

const NEON_API_BASE = "https://console.neon.tech/api/v2";

export type ProvisionedTenantBranch = {
  databaseUrl: string;
  mode: "neon_branch";
  provider: "neon";
  isolated: true;
  branchId: string;
  endpointId?: string;
  branchName: string;
  databaseName: string;
  adminDatabaseName: string;
  roleName: string;
  message: string;
  metadata: {
    neonProjectId: string;
    branchId: string;
    endpointId?: string;
    branchName: string;
    databaseName: string;
    adminDatabaseName: string;
    roleName: string;
    databaseUrlEncrypted: string;
    provisionedAt: string;
    isolationMode: "neon-branch";
    mode: "neon_branch";
    provider: "neon";
    parentBranchId?: string;
  };
};

function envValue(...keys: string[]) {
  for (const key of keys) {
    const value = String(process.env[key] || "").trim();
    if (value && value !== "********") return value;
  }
  return "";
}

function neonCredentials() {
  const apiKey = envValue("NEON_API_KEY");
  const projectId = envValue("NEON_PROJECT_ID");
  if (!apiKey || !projectId) {
    throw new Error(
      "Tenant branch isolation requires NEON_API_KEY and NEON_PROJECT_ID on the server.",
    );
  }
  return { apiKey, projectId };
}

function normalizeTenantSlug(value: string) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 63);
}

function asBoolean(value: unknown, fallback = true) {
  if (value == null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  return !["false", "0", "no", "off"].includes(String(value).trim().toLowerCase());
}

function mainConnectionParts() {
  const url = process.env.DATABASE_URL || "";
  let databaseName = "neondb";
  let roleName = "neondb_owner";
  if (url) {
    try {
      const parsed = new URL(url);
      databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, "")) || databaseName;
      roleName = decodeURIComponent(parsed.username) || roleName;
    } catch {
      // Fall back to Neon's conventional names.
    }
  }
  return { databaseName, roleName };
}

async function neonRequest(path: string, apiKey: string, init: RequestInit = {}) {
  const response = await fetch(`${NEON_API_BASE}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${apiKey}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers || {}),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    // Never include provider response bodies: they can contain connection
    // strings, project identifiers or other platform metadata.
    throw new Error(`Neon API request failed (${response.status})`);
  }
  const text = await response.text();
  return text ? JSON.parse(text) : {};
}

async function waitForNeonOperations(
  projectId: string,
  apiKey: string,
  operations: Array<{ id?: string }> = [],
) {
  const ids = operations.map((operation) => operation.id).filter(Boolean) as string[];
  if (!ids.length) return;

  const terminal = new Set(["finished", "succeeded", "completed"]);
  const failed = new Set(["failed", "error", "cancelled", "canceled"]);
  const deadline = Date.now() + 60_000;

  while (Date.now() < deadline) {
    const statuses = await Promise.all(
      ids.map(async (id) => {
        const data = await neonRequest(`/projects/${projectId}/operations/${id}`, apiKey);
        return String(data?.operation?.status || "").toLowerCase();
      }),
    );
    if (statuses.some((status) => failed.has(status))) {
      throw new Error(`Neon operation failed: ${statuses.join(", ")}`);
    }
    if (statuses.every((status) => terminal.has(status))) return;
    await new Promise((resolve) => setTimeout(resolve, 1_500));
  }

  throw new Error("Timed out waiting for Neon tenant branch provisioning to finish.");
}

async function verifyDatabaseConnection(databaseUrl: string) {
  const pool = new Pool({
    connectionString: normalizeDatabaseUrl(databaseUrl) || databaseUrl,
    connectionTimeoutMillis: 8_000,
    max: 1,
  });
  try {
    await pool.query("select 1");
  } finally {
    await pool.end().catch(() => undefined);
  }
}

/**
 * Best-effort Neon branch deletion. A missing project/branch or an already
 * deleted branch is treated as success so purge can continue.
 */
export async function deleteNeonTenantBranch(input: {
  projectId: string;
  branchId: string;
  apiKey?: string;
}): Promise<{ attempted: boolean; deleted: boolean; message: string }> {
  const projectId = String(input.projectId || "").trim();
  const branchId = String(input.branchId || "").trim();
  const apiKey = String(input.apiKey || envValue("NEON_API_KEY")).trim();
  if (!projectId || !branchId) {
    return { attempted: false, deleted: false, message: "No Neon project/branch id configured for this tenant." };
  }
  if (!apiKey) {
    return { attempted: false, deleted: false, message: "NEON_API_KEY is not configured; branch left in place." };
  }

  try {
    await neonRequest(`/projects/${projectId}/branches/${branchId}`, apiKey, { method: "DELETE" });
    return { attempted: true, deleted: true, message: `Deleted Neon branch ${branchId}.` };
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
    if (/not found|404|does not exist/i.test(message)) {
      return { attempted: true, deleted: true, message: `Neon branch ${branchId} was already gone.` };
    }
    return { attempted: true, deleted: false, message: `Neon branch delete failed: ${message}` };
  }
}

/**
 * Creates the exact Zyraos Neon branch layout:
 *
 *   1. normal Neon branch named `tenant-<slug>` (no schema-only init_source)
 *   2. wait for returned operations
 *   3. admin-only connection to the inherited database
 *   4. CREATE DATABASE tenant_<slug>
 *   5. clone live public schema DDL only
 *   6. return the tenant_<slug> URL as the tenant's connection string
 *
 * The inherited admin database is never handed to tenant code: it can contain
 * a full copy of platform metadata and other tenants' rows.
 */
export async function provisionTenantBranch(input: {
  tenantId: string;
  slug: string;
  name?: string;
}): Promise<ProvisionedTenantBranch> {
  const { apiKey, projectId } = neonCredentials();
  const slug = normalizeTenantSlug(input.slug);
  if (!slug) throw new Error("Tenant slug is required for Neon branch provisioning.");

  const parentBranchId = envValue("TENANT_NEON_PARENT_BRANCH_ID", "NEON_BRANCH_ID");
  const fallback = mainConnectionParts();
  const adminDatabaseName = envValue("TENANT_NEON_DATABASE_NAME") || fallback.databaseName;
  const roleName = envValue("TENANT_NEON_ROLE_NAME") || fallback.roleName;
  const pooled = asBoolean(process.env.TENANT_NEON_POOLED_CONNECTIONS, true);
  const branchName = `tenant-${slug}`;
  let branchIdForCleanup: string | null = null;

  try {
    const created = await neonRequest(`/projects/${projectId}/branches`, apiKey, {
      method: "POST",
      body: JSON.stringify({
        branch: {
          name: branchName,
          ...(parentBranchId ? { parent_id: parentBranchId } : {}),
        },
        endpoints: [{ type: "read_write" }],
      }),
    });

    const branchId = created?.branch?.id;
    const endpointId = created?.endpoints?.[0]?.id || created?.endpoint?.id;
    if (!branchId) throw new Error("Neon branch was created without a branch id.");
    branchIdForCleanup = String(branchId);

    await waitForNeonOperations(projectId, apiKey, created?.operations || []);

    const params = new URLSearchParams({
      branch_id: String(branchId),
      database_name: adminDatabaseName,
      role_name: roleName,
      pooled: pooled ? "true" : "false",
    });
    if (endpointId) params.set("endpoint_id", String(endpointId));

    const connection = await neonRequest(
      `/projects/${projectId}/connection_uri?${params.toString()}`,
      apiKey,
    );
    const branchAdminUrl =
      normalizeDatabaseUrl(connection?.uri || connection?.connection_uri || "") || "";
    if (!branchAdminUrl) throw new Error("Neon did not return a branch connection URI.");

    await verifyDatabaseConnection(branchAdminUrl);

    const isolated = await createIsolatedTenantDatabase(slug, branchAdminUrl);
    const provisionedAt = new Date().toISOString();

    return {
      databaseUrl: isolated.databaseUrl,
      mode: "neon_branch",
      provider: "neon",
      isolated: true,
      branchId: String(branchId),
      ...(endpointId ? { endpointId: String(endpointId) } : {}),
      branchName,
      databaseName: isolated.databaseName,
      adminDatabaseName,
      roleName,
      message: `Created isolated Neon branch ${branchName} with dedicated database ${isolated.databaseName}.`,
      metadata: {
        neonProjectId: projectId,
        branchId: String(branchId),
        ...(endpointId ? { endpointId: String(endpointId) } : {}),
        branchName,
        databaseName: isolated.databaseName,
        adminDatabaseName,
        roleName,
        databaseUrlEncrypted: encryptTenantSecret(isolated.databaseUrl),
        provisionedAt,
        isolationMode: "neon-branch",
        mode: "neon_branch",
        provider: "neon",
        ...(parentBranchId ? { parentBranchId } : {}),
      },
    };
  } catch (error) {
    if (branchIdForCleanup) {
      await deleteNeonTenantBranch({ projectId, branchId: branchIdForCleanup, apiKey }).catch(
        () => undefined,
      );
    }
    throw error;
  }
}

export { dropTenantDatabase, purgeTenantDatabase } from "./schema-clone";
