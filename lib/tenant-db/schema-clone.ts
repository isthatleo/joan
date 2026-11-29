import "server-only";

import { Pool } from "pg";

import { normalizeDatabaseUrl } from "./database-url";

/**
 * Zyraos-compatible tenant database cloning.
 *
 * A tenant never receives the inherited Neon database. It gets a dedicated
 * `tenant_<slug>` database with a live, schema-only clone of the current public
 * schema. No rows are copied, so no platform metadata or other tenant data can
 * leak through branch inheritance.
 *
 * Statements are grouped into dependency-safe tiers and run concurrently within
 * each tier, matching the original provisioning lifecycle.
 */

type ColumnRow = {
  column_name: string;
  data_type: string;
  udt_name: string;
  is_nullable: "YES" | "NO";
  column_default: string | null;
  character_maximum_length: number | null;
  numeric_precision: number | null;
  numeric_scale: number | null;
};

type TenantSchemaDDL = {
  createStatements: string[];
  pkStatements: string[];
  uniqueCheckStatements: string[];
  fkStatements: string[];
  indexStatements: string[];
};

function columnType(row: ColumnRow) {
  if (row.data_type === "character varying") {
    return row.character_maximum_length ? `varchar(${row.character_maximum_length})` : "varchar";
  }
  if (row.data_type === "numeric") {
    if (row.numeric_precision != null && row.numeric_scale != null) {
      return `numeric(${row.numeric_precision},${row.numeric_scale})`;
    }
    return "numeric";
  }
  if (row.data_type === "ARRAY") return `${row.udt_name.replace(/^_/, "")}[]`;
  return row.data_type;
}

export function sanitizeTenantDatabaseName(slug: string) {
  const cleaned = slug
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/^[^a-z_]/, "_")
    .slice(0, 40);
  return `tenant_${cleaned}`;
}

function withDatabaseName(connectionString: string, databaseName: string) {
  const url = new URL(connectionString);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

async function describeTable(sourcePool: Pool, table: string) {
  const [colsRes, constraintsRes, indexRes] = await Promise.all([
    sourcePool.query<ColumnRow>(
      `select column_name, data_type, udt_name, is_nullable, column_default, character_maximum_length, numeric_precision, numeric_scale
       from information_schema.columns where table_schema = 'public' and table_name = $1 order by ordinal_position`,
      [table],
    ),
    sourcePool.query<{ conname: string; def: string; contype: string }>(
      `select con.conname, pg_get_constraintdef(con.oid) as def, con.contype
       from pg_constraint con
       join pg_class rel on rel.oid = con.conrelid
       join pg_namespace nsp on nsp.oid = rel.relnamespace
       where nsp.nspname = 'public' and rel.relname = $1
       order by case con.contype when 'p' then 1 when 'u' then 2 when 'f' then 3 else 4 end`,
      [table],
    ),
    sourcePool.query<{ indexname: string; indexdef: string }>(
      `select i.relname as indexname, pg_get_indexdef(i.oid) as indexdef
       from pg_index ix
       join pg_class i on i.oid = ix.indexrelid
       join pg_class t on t.oid = ix.indrelid
       join pg_namespace n on n.oid = t.relnamespace
       where n.nspname = 'public' and t.relname = $1
         and not exists (select 1 from pg_constraint con where con.conindid = ix.indexrelid)`,
      [table],
    ),
  ]);

  const colDefs = colsRes.rows.map((row) => {
    let def = `  "${row.column_name}" ${columnType(row)}`;
    if (row.is_nullable === "NO") def += " NOT NULL";
    if (row.column_default != null) def += ` DEFAULT ${row.column_default}`;
    return def;
  });

  const pk: string[] = [];
  const uniqueCheck: string[] = [];
  const fk: string[] = [];
  for (const c of constraintsRes.rows) {
    const stmt = `ALTER TABLE "${table}" ADD CONSTRAINT "${c.conname}" ${c.def};`;
    if (c.contype === "p") pk.push(stmt);
    else if (c.contype === "f") fk.push(stmt);
    else uniqueCheck.push(stmt);
  }

  return {
    createStatement: `CREATE TABLE IF NOT EXISTS "${table}" (\n${colDefs.join(",\n")}\n);`,
    pk,
    uniqueCheck,
    fk,
    indexes: indexRes.rows.map((idx) => `${idx.indexdef};`),
  };
}

/**
 * Introspects the CURRENT live schema and returns everything needed to
 * reproduce it exactly, grouped by the order it must be applied in. This is
 * intentionally live introspection rather than a checked-in snapshot: columns
 * added by raw SQL are picked up too.
 */
export async function generateSchemaDDL(sourcePool: Pool): Promise<TenantSchemaDDL> {
  const tablesRes = await sourcePool.query<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name",
  );
  const tableNames = tablesRes.rows.map((row) => row.table_name);

  const perTable = await Promise.all(tableNames.map((table) => describeTable(sourcePool, table)));

  return {
    createStatements: perTable.map((table) => table.createStatement),
    pkStatements: perTable.flatMap((table) => table.pk),
    uniqueCheckStatements: perTable.flatMap((table) => table.uniqueCheck),
    fkStatements: perTable.flatMap((table) => table.fk),
    indexStatements: perTable.flatMap((table) => table.indexes),
  };
}

// A Neon branch can inherit an already-built tenant database from its parent,
// so re-applying DDL must be idempotent.
const IGNORABLE_ERROR_PATTERN = /already exists|multiple primary keys/i;

async function runBatch(pool: Pool, statements: string[]) {
  const errors: Array<{ statement: string; message: string }> = [];
  const results = await Promise.allSettled(statements.map((statement) => pool.query(statement)));
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      const message = result.reason instanceof Error ? result.reason.message : String(result.reason);
      if (!IGNORABLE_ERROR_PATTERN.test(message)) {
        errors.push({ statement: statements[index].slice(0, 200), message });
      }
    }
  });
  return errors;
}

export async function applySchemaDDL(targetPool: Pool, ddl: TenantSchemaDDL) {
  const tiers: Array<[string, string[]]> = [
    ["tables", ddl.createStatements],
    ["primary keys", ddl.pkStatements],
    ["unique/check constraints", ddl.uniqueCheckStatements],
    ["foreign keys", ddl.fkStatements],
    ["indexes", ddl.indexStatements],
  ];

  const errors: Array<{ statement: string; message: string }> = [];
  let total = 0;
  for (const [, statements] of tiers) {
    total += statements.length;
    errors.push(...(await runBatch(targetPool, statements)));
  }
  return { applied: total - errors.length, total, errors };
}

/**
 * Creates (or reuses) a dedicated database beside `adminConnectionString`,
 * clones the live schema into it, and returns its connection URL. Requires the
 * connecting role to have CREATEDB. Never copies rows.
 */
export async function createIsolatedTenantDatabase(slug: string, adminConnectionString: string) {
  const normalizedAdminUrl = normalizeDatabaseUrl(adminConnectionString) || adminConnectionString;
  const databaseName = sanitizeTenantDatabaseName(slug);
  const adminPool = new Pool({ connectionString: normalizedAdminUrl, max: 15 });

  try {
    const existing = await adminPool.query("select 1 from pg_database where datname = $1", [databaseName]);
    if (!existing.rows.length) {
      await adminPool.query(`CREATE DATABASE "${databaseName}"`);
    }

    const ddl = await generateSchemaDDL(adminPool);
    const tenantDatabaseUrl = withDatabaseName(normalizedAdminUrl, databaseName);
    const tenantPool = new Pool({ connectionString: tenantDatabaseUrl, max: 15 });
    try {
      const result = await applySchemaDDL(tenantPool, ddl);
      if (result.errors.length) {
        throw new Error(
          `Tenant schema provisioning for "${slug}" had ${result.errors.length} error(s); first: ${result.errors[0].message}`,
        );
      }
    } finally {
      await tenantPool.end();
    }

    return { databaseUrl: tenantDatabaseUrl, databaseName };
  } finally {
    await adminPool.end();
  }
}

export function isSharedDatabaseUrl(databaseUrl: string): boolean {
  const shared = normalizeDatabaseUrl(process.env.DATABASE_URL) || process.env.DATABASE_URL || "";
  const target = normalizeDatabaseUrl(databaseUrl) || databaseUrl;
  if (!shared || !target) return false;
  return shared === target;
}

/** Best-effort table drop for a dedicated tenant database. Refuses to touch main. */
export async function purgeTenantDatabase(databaseUrl: string): Promise<{ droppedTables: string[]; shared: boolean }> {
  if (isSharedDatabaseUrl(databaseUrl)) {
    return { droppedTables: [], shared: true };
  }

  const pool = new Pool({
    connectionString: normalizeDatabaseUrl(databaseUrl) || databaseUrl,
    connectionTimeoutMillis: 15000,
    max: 1,
  });
  try {
    const { rows } = await pool.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'`,
    );
    const tableNames = rows.map((row) => row.table_name);
    if (tableNames.length) {
      const identifiers = tableNames
        .map((name) => `"${name.replace(/"/g, '""')}"`)
        .join(", ");
      await pool.query(`drop table if exists ${identifiers} cascade`);
    }
    return { droppedTables: tableNames, shared: false };
  } finally {
    await pool.end().catch(() => undefined);
  }
}

function databaseNameFromUrl(connectionString: string) {
  const url = new URL(normalizeDatabaseUrl(connectionString) || connectionString);
  return decodeURIComponent(url.pathname.replace(/^\//, ""));
}

/**
 * Drops the dedicated `tenant_<slug>` database through the inherited admin
 * database. Refuses shared/main connections and any attempt to drop the admin
 * database itself.
 */
export async function dropTenantDatabase(input: {
  databaseUrl: string;
  databaseName: string;
  adminDatabaseName: string;
}): Promise<{ attempted: boolean; dropped: boolean; message: string }> {
  const targetUrl = normalizeDatabaseUrl(input.databaseUrl) || input.databaseUrl;
  const databaseName = String(input.databaseName || "").trim();
  const adminDatabaseName = String(input.adminDatabaseName || "").trim();
  if (isSharedDatabaseUrl(targetUrl)) {
    return { attempted: false, dropped: false, message: "Refused to drop the shared platform database." };
  }
  if (!databaseName || !adminDatabaseName || databaseName === adminDatabaseName) {
    return { attempted: false, dropped: false, message: "No dedicated tenant database configured for this tenant." };
  }
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(databaseName)) {
    return { attempted: false, dropped: false, message: "Tenant database name failed validation." };
  }
  if (databaseNameFromUrl(targetUrl) !== databaseName) {
    return { attempted: false, dropped: false, message: "Tenant connection does not match its database metadata." };
  }

  const adminUrl = withDatabaseName(targetUrl, adminDatabaseName);
  const pool = new Pool({ connectionString: adminUrl, connectionTimeoutMillis: 15000, max: 1 });
  try {
    await pool
      .query(
        `select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()`,
        [databaseName],
      )
      .catch(() => null);
    await pool.query(`drop database if exists "${databaseName.replace(/"/g, '""')}"`);
    return { attempted: true, dropped: true, message: `Dropped tenant database ${databaseName}.` };
  } finally {
    await pool.end().catch(() => undefined);
  }
}
