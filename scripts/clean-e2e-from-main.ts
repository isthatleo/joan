import { config as loadEnv } from "dotenv";

type DeleteSpec = {
  table: string;
  column: string;
  value: string;
  ids: string[];
};

function parseArgs(argv: string[]) {
  let slug = "joan-e2e";
  let dryRun = false;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--dry-run") {
      dryRun = true;
      continue;
    }
    if (arg === "--slug") {
      slug = argv[++index] || "";
      if (!slug) throw new Error("Missing value for --slug");
      continue;
    }
    if (arg.startsWith("--slug=")) {
      slug = arg.slice("--slug=".length);
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  slug = slug.trim().toLowerCase();
  if (!slug) throw new Error("--slug cannot be empty");
  return { slug, dryRun };
}

function safeIdentifier(value: string) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
    throw new Error(`Refusing to quote unsafe identifier: ${value}`);
  }
  return `"${value}"`;
}

async function main() {
  loadEnv();

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required");

  const { slug, dryRun } = parseArgs(process.argv.slice(2));
  const { neon } = await import("@neondatabase/serverless");
  const sql = neon(databaseUrl, { fullResults: false });

  const tenantRows = (await sql.query(
    "SELECT id FROM tenants WHERE slug = $1 LIMIT 2",
    [slug],
  )) as Array<{ id: string }>;
  if (tenantRows.length !== 1) {
    throw new Error(`Expected one tenant with slug ${slug}, found ${tenantRows.length}`);
  }
  const tenantId = tenantRows[0].id;

  const userRows = (await sql.query(
    "SELECT id FROM users WHERE tenant_id = $1",
    [tenantId],
  )) as Array<{ id: string }>;
  const roleRows = (await sql.query(
    "SELECT id FROM roles WHERE tenant_id = $1",
    [tenantId],
  )) as Array<{ id: string }>;
  const patientRows = (await sql.query(
    "SELECT id FROM patients WHERE tenant_id = $1",
    [tenantId],
  )) as Array<{ id: string }>;

  const userIds = userRows.map((row) => row.id);
  const roleIds = roleRows.map((row) => row.id);
  const patientIds = patientRows.map((row) => row.id);

  const columns = (await sql.query(`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_name IN ('tenant_id', 'user_id', 'role_id', 'patient_id')
    ORDER BY table_name, column_name
  `)) as Array<{ table_name: string; column_name: string }>;

  const excludedTables = new Set([
    "tenants",
    "provisioning_runs",
    "platform_invoices",
    "user",
    "account",
    "session",
    "verification",
    "apikey",
    "jwks",
  ]);

  const specs: DeleteSpec[] = [];
  for (const column of columns) {
    const table = column.table_name;
    if (excludedTables.has(table)) continue;

    if (column.column_name === "tenant_id") {
      specs.push({ table, column: "tenant_id", value: tenantId, ids: [tenantId] });
    } else if (column.column_name === "user_id" && userIds.length) {
      specs.push({ table, column: "user_id", value: "app-users", ids: userIds });
    } else if (column.column_name === "role_id" && roleIds.length) {
      specs.push({ table, column: "role_id", value: "tenant-roles", ids: roleIds });
    } else if (column.column_name === "patient_id" && patientIds.length) {
      specs.push({ table, column: "patient_id", value: "tenant-patients", ids: patientIds });
    }
  }

  const uniqueSpecs = specs.filter(
    (spec, index) =>
      specs.findIndex(
        (candidate) => candidate.table === spec.table && candidate.column === spec.column,
      ) === index,
  );

  if (dryRun) {
    console.log(
      JSON.stringify(
        {
          mode: "dry-run",
          slug,
          tenantId,
          counts: { users: userIds.length, roles: roleIds.length, patients: patientIds.length },
          deletes: uniqueSpecs.map(({ table, column, value }) => ({ table, column, value })),
        },
        null,
        2,
      ),
    );
    return;
  }

  const pending = new Map<string, DeleteSpec>();
  uniqueSpecs.forEach((spec, index) => pending.set(`${index}:${spec.table}.${spec.column}`, spec));
  const removed: Array<{ table: string; column: string; rows: number }> = [];

  // FK-safe iterative pass: child rows are removed first; anything still
  // blocked by a dependency is retried on the next pass.
  for (let pass = 0; pass < 8 && pending.size; pass += 1) {
    let progressed = false;
    for (const [key, spec] of [...pending.entries()]) {
      const table = safeIdentifier(spec.table);
      const column = safeIdentifier(spec.column);
      try {
        const rows = (await sql.query(
          `DELETE FROM ${table} WHERE ${column} = ANY($1::uuid[]) RETURNING 1`,
          [spec.ids],
        )) as unknown[];
        pending.delete(key);
        if (rows.length) {
          removed.push({ table: spec.table, column: spec.column, rows: rows.length });
        }
        progressed = true;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!/foreign key constraint/i.test(message)) throw error;
      }
    }
    if (!progressed) break;
  }

  if (pending.size) {
    const remaining = [...pending.values()].map(({ table, column }) => `${table}.${column}`);
    throw new Error(`Could not remove rows blocked by foreign keys: ${remaining.join(", ")}`);
  }

  // The platform tenant registry row is intentionally preserved; it must stay
  // on main and point at the encrypted tenant branch connection string.
  console.log(
    JSON.stringify(
      {
        mode: "applied",
        slug,
        tenantId,
        removed,
        preserved: ["tenants registry row", "Better Auth identity rows"],
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
