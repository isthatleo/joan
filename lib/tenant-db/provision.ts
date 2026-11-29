import "server-only";

import { encryptTenantSecret } from "./registry";

const NEON_API_BASE = "https://console.neon.tech/api/v2";

export type ProvisionedTenantBranch = {
  branchId: string;
  endpointId?: string;
  host?: string;
  databaseName: string;
  roleName: string;
  databaseUrl: string;
  metadata: {
    branchId: string;
    endpointId?: string;
    host?: string;
    databaseName: string;
    roleName: string;
    databaseUrlEncrypted: string;
    provisionedAt: string;
    isolationMode: "neon-branch";
  };
};

function neonCredentials() {
  const apiKey = process.env.NEON_API_KEY;
  const projectId = process.env.NEON_PROJECT_ID;
  if (!apiKey || !projectId) {
    throw new Error(
      "Tenant branch isolation requires NEON_API_KEY and NEON_PROJECT_ID on the server."
    );
  }
  return { apiKey, projectId };
}

function mainConnectionParts() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const parsed = new URL(url);
  return {
    databaseName: decodeURIComponent(parsed.pathname.replace(/^\//, "")) || "neondb",
    roleName: decodeURIComponent(parsed.username) || "neondb_owner",
  };
}

function shortId(value: string) {
  return value.replace(/[^a-z0-9]/gi, "").slice(0, 10).toLowerCase() || "tenant";
}

async function neonFetch(path: string, init: RequestInit = {}) {
  const { apiKey } = neonCredentials();
  const response = await fetch(`${NEON_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  if (!response.ok) {
    // Never include provider response bodies: they can contain connection
    // strings or project identifiers.
    throw new Error(`Neon API request failed (${response.status})`);
  }
  return text ? JSON.parse(text) : {};
}

function endpointOf(payload: any) {
  const endpoints = Array.isArray(payload?.endpoints) ? payload.endpoints : [];
  return endpoints.find((endpoint: any) => endpoint?.type === "read_write") || endpoints[0] || null;
}

async function waitForBranch(projectId: string, branchId: string) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const payload = await neonFetch(`/projects/${projectId}/branches/${branchId}`);
    const state = payload?.branch?.current_state;
    if (state === "ready" || payload?.branch?.pending_state === "ready") {
      return payload;
    }
    await new Promise((resolve) => setTimeout(resolve, 2_500));
  }
  throw new Error("Neon tenant branch did not become ready in time");
}

/**
 * Creates a schema-only Neon branch for one tenant. No rows from the main
 * branch are copied, so a new tenant branch starts with zero patient or staff
 * records and cannot inherit another tenant's data.
 */
export async function provisionTenantBranch(input: {
  tenantId: string;
  slug: string;
  name?: string;
}): Promise<ProvisionedTenantBranch> {
  const { projectId } = neonCredentials();
  const { databaseName, roleName } = mainConnectionParts();

  const created = await neonFetch(`/projects/${projectId}/branches`, {
    method: "POST",
    body: JSON.stringify({
      endpoints: [{ type: "read_write" }],
      branch: {
        name: `tenant-${shortId(input.slug)}-${shortId(input.tenantId)}`,
        init_source: "parent-schema",
      },
      annotation_value: {
        purpose: "tenant-isolation",
        tenant_id: input.tenantId,
        tenant_slug: input.slug,
      },
    }),
  });

  const branchId = created?.branch?.id;
  if (!branchId) throw new Error("Neon did not return a tenant branch id");

  let ready = created;
  if (created?.branch?.current_state !== "ready") {
    ready = await waitForBranch(projectId, branchId);
  }
  const endpoint = endpointOf(ready) || endpointOf(created);

  const query = new URLSearchParams({
    branch_id: branchId,
    database_name: databaseName,
    role_name: roleName,
    pooled: "true",
  });
  if (endpoint?.id) query.set("endpoint_id", String(endpoint.id));
  const connection = await neonFetch(`/projects/${projectId}/connection_uri?${query.toString()}`);
  const databaseUrl = String(connection?.uri || "");
  if (!databaseUrl) throw new Error("Neon did not return a tenant branch connection string");

  const provisionedAt = new Date().toISOString();
  return {
    branchId,
    endpointId: endpoint?.id ? String(endpoint.id) : undefined,
    host: endpoint?.host ? String(endpoint.host) : undefined,
    databaseName,
    roleName,
    databaseUrl,
    metadata: {
      branchId,
      ...(endpoint?.id ? { endpointId: String(endpoint.id) } : {}),
      ...(endpoint?.host ? { host: String(endpoint.host) } : {}),
      databaseName,
      roleName,
      databaseUrlEncrypted: encryptTenantSecret(databaseUrl),
      provisionedAt,
      isolationMode: "neon-branch",
    },
  };
}
