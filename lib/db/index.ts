import { config } from "dotenv";
config();

export { db } from "../tenant-db/active";
export { getActiveDb } from "../tenant-db/active";
export { platformDb, platformSql } from "../tenant-db/platform";
export {
  clearTenantConnectionCache,
  decryptTenantSecret,
  encryptTenantSecret,
  getTenantBranchMetadata,
  getTenantDb,
  getTenantDbByUrl,
  resolveTenantConnectionUrl,
} from "../tenant-db/registry";

export type { TenantBranchMetadata } from "../tenant-db/registry";
