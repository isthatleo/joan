import { config as loadEnv } from "dotenv";
import { eq } from "drizzle-orm";

import { tenants } from "../lib/db/schema";
import { platformDb } from "../lib/tenant-db/platform";
import { clearTenantConnectionCache, encryptTenantSecret } from "../lib/tenant-db/registry";

type Args = {
  slug: string;
  branchId: string;
  endpointId?: string;
  host?: string;
  databaseName: string;
  roleName: string;
};

function parseArgs(argv: string[]): Args {
  const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) throw new Error(`Unknown argument: ${arg}`);
    const key = arg.slice(2);
    const value = argv[++index];
    if (!value || value.startsWith("--")) throw new Error(`Missing value for ${arg}`);
    values.set(key, value);
  }

  const slug = (values.get("slug") || "joan-e2e").trim().toLowerCase();
  const branchId = values.get("branch-id")?.trim();
  const databaseName = values.get("database-name")?.trim();
  const roleName = values.get("role-name")?.trim();
  if (!slug) throw new Error("--slug cannot be empty");
  if (!branchId) throw new Error("--branch-id is required");
  if (!databaseName) throw new Error("--database-name is required");
  if (!roleName) throw new Error("--role-name is required");

  return {
    slug,
    branchId,
    endpointId: values.get("endpoint-id")?.trim() || undefined,
    host: values.get("host")?.trim() || undefined,
    databaseName,
    roleName,
  };
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

async function main() {
  loadEnv();

  const branchUrl = process.env.TENANT_BRANCH_DATABASE_URL;
  const mainUrl = process.env.DATABASE_URL;
  if (!branchUrl) throw new Error("TENANT_BRANCH_DATABASE_URL is required");
  if (!mainUrl) throw new Error("DATABASE_URL is required");
  if (branchUrl === mainUrl) throw new Error("Refusing to store the shared main branch as a tenant branch");

  const args = parseArgs(process.argv.slice(2));
  const tenant = await platformDb.query.tenants.findFirst({
    where: eq(tenants.slug, args.slug),
  });
  if (!tenant) throw new Error(`Tenant ${args.slug} was not found in the platform registry`);

  const metadata = asObject(tenant.metadata);
  const [updated] = await platformDb
    .update(tenants)
    .set({
      metadata: {
        ...metadata,
        neonBranch: {
          branchId: args.branchId,
          ...(args.endpointId ? { endpointId: args.endpointId } : {}),
          ...(args.host ? { host: args.host } : {}),
          databaseName: args.databaseName,
          roleName: args.roleName,
          databaseUrlEncrypted: encryptTenantSecret(branchUrl),
          provisionedAt: new Date().toISOString(),
          isolationMode: "neon-branch" as const,
        },
      },
      updatedAt: new Date(),
    })
    .where(eq(tenants.id, tenant.id))
    .returning({ id: tenants.id, slug: tenants.slug });

  clearTenantConnectionCache(tenant.id, args.slug);

  console.log(
    JSON.stringify(
      {
        ok: true,
        tenantId: updated?.id ?? tenant.id,
        slug: updated?.slug ?? args.slug,
        branchId: args.branchId,
        endpointId: args.endpointId ?? null,
        storedEncryptedConnection: true,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(
    message
      .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[redacted-database-url]")
      .replace(/Bearer\s+\S+/gi, "Bearer [redacted]"),
  );
  process.exit(1);
});
