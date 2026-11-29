import { config } from "dotenv";
config();

import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import * as schema from "../db/schema";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is not set");
}

type RawQueryArgs = [TemplateStringsArray, ...unknown[]] | [string, unknown[]?];

/**
 * The platform connection always points at the main Neon branch. It owns only
 * cross-tenant metadata: tenant registry, branch secret references, platform
 * billing plans/invoices, and the Better Auth identity directory.
 *
 * Tenant-owned queries must go through the dynamic `db` export in `lib/db`.
 */
export const platformSql = neon(process.env.DATABASE_URL, { fullResults: false });

const basePlatformDb = drizzle(platformSql, { schema });

async function queryRaw(...args: RawQueryArgs) {
  if (Array.isArray(args[0]) && "raw" in args[0]) {
    const [strings, ...params] = args as [TemplateStringsArray, ...unknown[]];
    return platformSql(strings, ...params);
  }
  const [query, params] = args as [string, unknown[]?];
  return platformSql.query(query, params);
}

export const platformDb = Object.assign(basePlatformDb, {
  $queryRaw: queryRaw,
  $sql: platformSql,
});

export type PlatformDatabase = typeof platformDb;
