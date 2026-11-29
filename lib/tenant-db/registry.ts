import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { eq, ilike, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";

import * as schema from "../db/schema";
import { tenants } from "../db/schema";
import { platformDb, platformSql } from "./platform";

type RawQueryArgs = [TemplateStringsArray, ...unknown[]] | [string, unknown[]?];

export type TenantBranchMetadata = {
  neonProjectId?: string;
  branchId?: string;
  endpointId?: string;
  host?: string;
  branchName?: string;
  databaseName?: string;
  adminDatabaseName?: string;
  roleName?: string;
  databaseUrlEncrypted?: string;
  provisionedAt?: string;
  isolationMode?: "neon-branch";
  mode?: "neon_branch";
  provider?: "neon";
  parentBranchId?: string;
};

const tenantDbCache = new Map<string, ReturnType<typeof createTenantDb>>();
const metadataCache = new Map<string, { value: TenantBranchMetadata | null; expiresAt: number }>();

function encryptionSecrets() {
  return [
    process.env.TENANT_DB_ENCRYPTION_KEY,
    process.env.BETTER_AUTH_SECRET,
    process.env.DATABASE_URL,
  ]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
}

function deriveKey() {
  const [secret] = encryptionSecrets();
  if (!secret) throw new Error("TENANT_DB_ENCRYPTION_KEY or BETTER_AUTH_SECRET is required");
  return createHash("sha256").update(secret).digest();
}

/** All known keys, so metadata written before a secret was added stays readable. */
function candidateKeys() {
  const keys = new Map<string, Buffer>();
  for (const secret of encryptionSecrets()) {
    const key = createHash("sha256").update(secret).digest();
    keys.set(key.toString("base64"), key);
  }
  return Array.from(keys.values());
}

export function encryptTenantSecret(plaintext: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64");
}

export function decryptTenantSecret(ciphertext: string) {
  const raw = Buffer.from(ciphertext, "base64");
  if (raw.length < 29) throw new Error("Invalid encrypted tenant secret");
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const encrypted = raw.subarray(28);

  let lastError: unknown = null;
  for (const key of candidateKeys()) {
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Invalid encrypted tenant secret");
}

function readBranchMetadata(value: unknown): TenantBranchMetadata | null {
  if (!value || typeof value !== "object") return null;
  const metadata = value as Record<string, any>;
  const branch = metadata.neonBranch || metadata.tenantBranch || metadata.branch;
  if (!branch || typeof branch !== "object") return null;
  const normalized = branch as Record<string, any>;
  return {
    neonProjectId: typeof normalized.neonProjectId === "string" ? normalized.neonProjectId : undefined,
    branchId: typeof normalized.branchId === "string" ? normalized.branchId : undefined,
    endpointId: typeof normalized.endpointId === "string" ? normalized.endpointId : undefined,
    host: typeof normalized.host === "string" ? normalized.host : undefined,
    branchName: typeof normalized.branchName === "string" ? normalized.branchName : undefined,
    databaseName: typeof normalized.databaseName === "string" ? normalized.databaseName : undefined,
    adminDatabaseName:
      typeof normalized.adminDatabaseName === "string" ? normalized.adminDatabaseName : undefined,
    roleName: typeof normalized.roleName === "string" ? normalized.roleName : undefined,
    databaseUrlEncrypted:
      typeof normalized.databaseUrlEncrypted === "string" ? normalized.databaseUrlEncrypted : undefined,
    provisionedAt: typeof normalized.provisionedAt === "string" ? normalized.provisionedAt : undefined,
    isolationMode: normalized.isolationMode === "neon-branch" ? "neon-branch" : undefined,
    mode: normalized.mode === "neon_branch" ? "neon_branch" : undefined,
    provider: normalized.provider === "neon" ? "neon" : undefined,
    parentBranchId: typeof normalized.parentBranchId === "string" ? normalized.parentBranchId : undefined,
  };
}

export function getTenantBranchMetadata(metadata: unknown) {
  return readBranchMetadata(metadata);
}

/** Reads normalized branch metadata using the same fail-closed resolver as DB routing. */
export async function loadTenantBranchMetadata(input: { tenantId?: string; slug?: string }) {
  return loadBranchMetadata(input);
}

async function loadBranchMetadata(input: { tenantId?: string; slug?: string }) {
  const key = input.tenantId ? `id:${input.tenantId}` : `slug:${String(input.slug || "").toLowerCase()}`;
  const cached = metadataCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const slug = String(input.slug || "").toLowerCase();
  const rows = await platformDb
    .select({ id: tenants.id, metadata: tenants.metadata })
    .from(tenants)
    .where(
      input.tenantId
        ? eq(tenants.id, input.tenantId)
        : or(eq(tenants.slug, slug), ilike(tenants.slug, slug)),
    )
    .limit(2)
    .catch(() => []);

  // Ambiguous identity must fail closed. Slugs are unique, but an exact id and
  // a fuzzy slug should never silently select different branches.
  const value = rows.length === 1 ? readBranchMetadata(rows[0].metadata) : null;
  metadataCache.set(key, { value, expiresAt: Date.now() + 30_000 });
  return value;
}

export function clearTenantConnectionCache(tenantId?: string, slug?: string) {
  if (tenantId) metadataCache.delete(`id:${tenantId}`);
  if (slug) metadataCache.delete(`slug:${slug.toLowerCase()}`);
  tenantDbCache.clear();
}

function createTenantDb(connectionUrl: string) {
  const sql = neon(connectionUrl, { fullResults: false });
  const base = drizzle(sql, { schema });

  async function queryRaw(...args: RawQueryArgs) {
    if (Array.isArray(args[0]) && "raw" in args[0]) {
      const [strings, ...params] = args as [TemplateStringsArray, ...unknown[]];
      return sql(strings, ...params);
    }
    const [query, params] = args as [string, unknown[]?];
    return sql.query(query, params);
  }

  return Object.assign(base, { $queryRaw: queryRaw, $sql: sql });
}

export async function getTenantDbByUrl(connectionUrl: string) {
  const existing = tenantDbCache.get(connectionUrl);
  if (existing) return existing;
  const created = createTenantDb(connectionUrl);
  tenantDbCache.set(connectionUrl, created);
  return created;
}

/**
 * Tenant-owned tables have foreign keys to `tenants`, while the authoritative
 * registry row stays on the platform branch. Each tenant branch therefore gets
 * a single mirror of its own registry row so those FKs resolve without ever
 * copying another tenant's data into the branch.
 */
export async function ensureTenantBranchRow(
  db: ReturnType<typeof createTenantDb>,
  tenant: {
    id: string;
    name: string;
    slug: string;
    plan: string;
    contactEmail?: string | null;
  },
) {
  const existing = await db.query.tenants
    .findFirst({ where: eq(tenants.id, tenant.id) })
    .catch(() => null);
  if (existing) return existing;

  const now = new Date();
  const [created] = await db
    .insert(tenants)
    .values({
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      plan: tenant.plan,
      contactEmail: tenant.contactEmail ?? null,
      isActive: true,
      provisioningStatus: "active",
      provisionedAt: now,
      metadata: { isolationMode: "neon-branch", mirrorOf: "platform-registry" },
    })
    .returning();
  return created;
}

export async function resolveTenantConnectionUrl(input: { tenantId?: string; slug?: string }) {
  const metadata = await loadBranchMetadata(input);
  if (!metadata?.databaseUrlEncrypted) return null;
  try {
    const url = decryptTenantSecret(metadata.databaseUrlEncrypted);
    return url || null;
  } catch {
    return null;
  }
}

export async function getTenantDb(input: { tenantId?: string; slug?: string }) {
  const url = await resolveTenantConnectionUrl(input);
  if (!url) {
    throw new Error(
      "Tenant database branch is not provisioned. Provision the tenant's Neon branch before serving tenant data.",
    );
  }
  return getTenantDbByUrl(url);
}

export { platformDb, platformSql };
