import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";

let tenantStorageSchemaReady = false;

export async function ensureTenantStorageUsageSchema() {
  if (tenantStorageSchemaReady) return;
  await db.execute(sql`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`).catch(() => null);
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS "tenant_storage_usage" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
      "source" text NOT NULL,
      "source_id" text,
      "bytes" bigint NOT NULL DEFAULT 0,
      "metadata" jsonb DEFAULT '{}'::jsonb,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS "tenant_storage_usage_tenant_idx" ON "tenant_storage_usage" ("tenant_id")`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS "tenant_storage_usage_source_idx" ON "tenant_storage_usage" ("tenant_id", "source")`);
  tenantStorageSchemaReady = true;
}

export async function recordTenantStorageUsage(input: {
  tenantId: string;
  source: string;
  sourceId?: string | null;
  bytes: number;
  metadata?: Record<string, unknown>;
}) {
  await ensureTenantStorageUsageSchema();
  const bytes = Math.max(0, Math.trunc(Number(input.bytes || 0)));
  if (!input.tenantId || bytes <= 0) return null;

  // Replacing an asset for the same source/sourceId must not add a second
  // accounting row. Insert first, then remove any older rows so a failed
  // upload never deletes the previous accounting.
  const id = randomUUID();
  const sourceId = input.sourceId || null;
  await db.execute(sql`
    INSERT INTO "tenant_storage_usage" ("id", "tenant_id", "source", "source_id", "bytes", "metadata", "created_at", "updated_at")
    VALUES (${id}, ${input.tenantId}, ${input.source}, ${sourceId}, ${bytes}, ${JSON.stringify(input.metadata || {})}::jsonb, now(), now())
  `);
  await db.execute(sql`
    DELETE FROM "tenant_storage_usage"
    WHERE "tenant_id" = ${input.tenantId}
      AND "source" = ${input.source}
      AND "source_id" IS NOT DISTINCT FROM ${sourceId}
      AND "id" <> ${id}
  `);
  return { tenantId: input.tenantId, bytes };
}

export async function getTenantStorageUsageBytes(tenantId: string) {
  await ensureTenantStorageUsageSchema();
  const result = await db.execute(sql`
    SELECT coalesce(sum(bytes), 0)::bigint AS bytes
    FROM "tenant_storage_usage"
    WHERE "tenant_id" = ${tenantId}
  `) as any;
  const raw = result?.rows?.[0]?.bytes ?? 0;
  const bytes = typeof raw === "string" ? Number(raw) : Number(raw || 0);
  return Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
}

export function bytesToGb(bytes: number) {
  const gb = Number(bytes || 0) / (1024 * 1024 * 1024);
  return Math.round(gb * 1000) / 1000;
}

export function estimateJsonBytes(value: unknown) {
  try {
    return Buffer.byteLength(JSON.stringify(value ?? null), "utf8");
  } catch {
    return 0;
  }
}

/**
 * Uploaded bytes are counted exactly once. A JSON estimate is only used when
 * there is no file upload, so an upload is never double counted.
 */
export function buildStorageAccountingBytes(uploadedBytes: number, jsonValue?: unknown) {
  const bytes = Math.max(0, Math.trunc(Number(uploadedBytes || 0)));
  return bytes > 0 ? bytes : Math.max(0, estimateJsonBytes(jsonValue));
}
