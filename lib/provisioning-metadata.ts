import crypto from "node:crypto";
import { eq, inArray, sql } from "drizzle-orm";
import { platformDb } from "@/lib/db";
import { user as authUser, account as authAccount, session as authSession } from "@/lib/auth-schema";
import {
  auditLogs,
  commercialAgreements,
  commercialDocumentEvents,
  commercialDocumentVersions,
  commercialDocuments,
  contractSignatories,
  notifications,
  platformInvoices,
  provisioningRuns,
  commercialSnapshots,
  subscriptions,
  tenantModules,
  tenants,
} from "@/lib/db/schema";
import type { CommercialPlanInput, ProvisioningQuote } from "@/lib/provisioning-pricing";
import { expandModuleKeys } from "@/lib/tenant-modules";

let schemaReady = false;

/**
 * The platform registry uses the same Neon HTTP connection as billing. These
 * statements are idempotent so a fresh deployment can create the provisioning
 * metadata tables without requiring a separate migration step.
 */
export async function ensureProvisioningMetadataSchema() {
  if (schemaReady) return;
  await platformDb.execute(sql`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`).catch(() => null);

  await platformDb.execute(sql`
    CREATE TABLE IF NOT EXISTS "tenant_modules" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      "deleted_at" timestamp,
      "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
      "module_key" text NOT NULL,
      "module_name" text NOT NULL,
      "is_enabled" boolean DEFAULT true NOT NULL
    )
  `);
  await platformDb.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS "tenant_modules_tenant_key_idx"
      ON "tenant_modules" ("tenant_id", "module_key")
  `);
  await platformDb.execute(sql`
    CREATE INDEX IF NOT EXISTS "tenant_modules_tenant_idx"
      ON "tenant_modules" ("tenant_id")
  `);

  await platformDb.execute(sql`
    CREATE TABLE IF NOT EXISTS "commercial_agreements" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      "deleted_at" timestamp,
      "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
      "plan_id" uuid REFERENCES "subscription_plans"("id"),
      "agreement_number" text NOT NULL UNIQUE,
      "status" text DEFAULT 'awaiting_signature' NOT NULL,
      "currency" text DEFAULT 'USD' NOT NULL,
      "values" jsonb DEFAULT '{}'::jsonb NOT NULL,
      "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
      "signed_at" timestamp
    )
  `);
  await platformDb.execute(sql`
    CREATE INDEX IF NOT EXISTS "commercial_agreement_tenant_idx"
      ON "commercial_agreements" ("tenant_id")
  `);

  await platformDb.execute(sql`
    CREATE TABLE IF NOT EXISTS "subscriptions" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      "deleted_at" timestamp,
      "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
      "plan_id" uuid REFERENCES "subscription_plans"("id"),
      "agreement_id" uuid REFERENCES "commercial_agreements"("id"),
      "status" text DEFAULT 'active' NOT NULL,
      "billing_interval" text,
      "current_period_start" timestamp,
      "current_period_end" timestamp,
      "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL
    )
  `);
  await platformDb.execute(sql`
    CREATE INDEX IF NOT EXISTS "subscription_tenant_idx"
      ON "subscriptions" ("tenant_id")
  `);

  await platformDb.execute(sql`
    CREATE TABLE IF NOT EXISTS "commercial_snapshots" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      "deleted_at" timestamp,
      "agreement_id" uuid NOT NULL REFERENCES "commercial_agreements"("id") ON DELETE CASCADE,
      "snapshot_key" text NOT NULL,
      "payload" jsonb DEFAULT '{}'::jsonb NOT NULL
    )
  `);
  await platformDb.execute(sql`
    CREATE INDEX IF NOT EXISTS "commercial_snapshot_agreement_idx"
      ON "commercial_snapshots" ("agreement_id")
  `);

  await platformDb.execute(sql`
    CREATE TABLE IF NOT EXISTS "commercial_documents" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      "deleted_at" timestamp,
      "agreement_id" uuid NOT NULL REFERENCES "commercial_agreements"("id") ON DELETE CASCADE,
      "document_type" text NOT NULL,
      "title" text NOT NULL,
      "status" text DEFAULT 'published' NOT NULL,
      "storage_key" text,
      "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL
    )
  `);
  await platformDb.execute(sql`
    CREATE INDEX IF NOT EXISTS "commercial_document_agreement_idx"
      ON "commercial_documents" ("agreement_id")
  `);

  await platformDb.execute(sql`
    CREATE TABLE IF NOT EXISTS "commercial_document_versions" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      "deleted_at" timestamp,
      "document_id" uuid NOT NULL REFERENCES "commercial_documents"("id") ON DELETE CASCADE,
      "version" text NOT NULL,
      "content_hash" text NOT NULL,
      "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL
    )
  `);
  await platformDb.execute(sql`
    CREATE INDEX IF NOT EXISTS "commercial_document_version_doc_idx"
      ON "commercial_document_versions" ("document_id")
  `);

  await platformDb.execute(sql`
    CREATE TABLE IF NOT EXISTS "commercial_document_events" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      "deleted_at" timestamp,
      "document_id" uuid NOT NULL REFERENCES "commercial_documents"("id") ON DELETE CASCADE,
      "event_type" text NOT NULL,
      "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL
    )
  `);
  await platformDb.execute(sql`
    CREATE INDEX IF NOT EXISTS "commercial_document_event_doc_idx"
      ON "commercial_document_events" ("document_id")
  `);

  await platformDb.execute(sql`
    CREATE TABLE IF NOT EXISTS "contract_signatories" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      "deleted_at" timestamp,
      "agreement_id" uuid NOT NULL REFERENCES "commercial_agreements"("id") ON DELETE CASCADE,
      "name" text NOT NULL,
      "email" text NOT NULL,
      "role" text DEFAULT 'workspace_administrator' NOT NULL,
      "status" text DEFAULT 'awaiting_signature' NOT NULL,
      "signed_at" timestamp
    )
  `);
  await platformDb.execute(sql`
    CREATE INDEX IF NOT EXISTS "contract_signatory_agreement_idx"
      ON "contract_signatories" ("agreement_id")
  `);

  await platformDb.execute(sql`ALTER TABLE "audit_logs" ADD COLUMN IF NOT EXISTS "ip_address" text`);
  await platformDb.execute(sql`ALTER TABLE "audit_logs" ADD COLUMN IF NOT EXISTS "user_agent" text`);
  await platformDb.execute(sql`ALTER TABLE "platform_invoices" ADD COLUMN IF NOT EXISTS "agreement_id" uuid`);
  await platformDb.execute(sql`ALTER TABLE "platform_invoices" ADD COLUMN IF NOT EXISTS "subscription_id" uuid`);
  await platformDb.execute(sql`ALTER TABLE "platform_invoices" ADD COLUMN IF NOT EXISTS "quote_id" text`);

  schemaReady = true;
}

function humanizeModuleKey(key: string) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

export const TRACKED_TENANT_MODULE_KEYS = [
  "appointments",
  "pharmacy",
  "lab",
  "billing",
  "guardians",
  "patientPortal",
  "messaging",
  "reports",
  "analytics",
  "queue",
  "vitals",
  "carePlans",
  "feedback",
  "inventory",
  "qualityControl",
  "emergency",
  "telemedicine",
  "insurance",
  "inpatient",
  "patients",
] as const;

/** Writes authoritative module rows for a newly provisioned tenant. */
export async function writeTenantModules(input: { tenantId: string; modules: string[] }) {
  await ensureProvisioningMetadataSchema();
  const configured = input.modules
    .map((module) => String(module).trim())
    .filter((module) => module.length > 0 && module.length <= 80);
  const enabled = Array.from(new Set(expandModuleKeys(configured)));
  const keys = Array.from(
    new Set([
      ...TRACKED_TENANT_MODULE_KEYS,
      ...enabled,
      ...enabled.map((key) => key.toLowerCase()),
    ]),
  );
  const rows = keys.map((key) => ({
    tenantId: input.tenantId,
    moduleKey: key,
    moduleName: humanizeModuleKey(key),
    isEnabled: enabled.some((module) => module.toLowerCase() === key.toLowerCase()),
  }));

  await platformDb
    .insert(tenantModules)
    .values(rows)
    .onConflictDoUpdate({
      target: [tenantModules.tenantId, tenantModules.moduleKey],
      set: {
        moduleName: sql`excluded.module_name`,
        isEnabled: sql`excluded.is_enabled`,
        updatedAt: new Date(),
      },
    });
  return { enabled, tracked: keys.length };
}

function reference(prefix: string) {
  const now = new Date();
  return `${prefix}-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-${crypto
    .randomUUID()
    .slice(0, 8)
    .toUpperCase()}`;
}

/** Creates the agreement/document/signatory/subscription chain before invoices. */
export async function createCommercialChain(input: {
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  plan: CommercialPlanInput;
  quote: ProvisioningQuote;
  adminName: string;
  adminEmail: string;
  portalUrl: string;
  requestedBy?: string | null;
}) {
  await ensureProvisioningMetadataSchema();

  const agreementNumber = reference("JAG");
  const contractNumber = reference("JCT");
  const snapshotKey = reference("JSN");
  const portalRoot = input.portalUrl.replace(/\/+$/, "").replace(/\/login$/i, "");
  const signUrl = `${portalRoot}/billing/platform-invoices`;
  const currency = input.quote.setup.currency;
  const values = {
    setupAmount: input.quote.setup.amount,
    accessAmount: input.quote.access?.amount || "0",
    accessInterval: input.quote.access?.interval || null,
    maintenancePercent: input.quote.access?.maintenance?.percent || null,
    setupItems: input.quote.setup.items,
  };

  const [agreement] = await platformDb
    .insert(commercialAgreements)
    .values({
      tenantId: input.tenantId,
      planId: input.plan.id,
      agreementNumber,
      status: "awaiting_signature",
      currency,
      values,
      metadata: {
        tenantSlug: input.tenantSlug,
        tenantName: input.tenantName,
        planCode: input.plan.code,
        contractNumber,
        requestedBy: input.requestedBy || null,
      },
    })
    .returning();

  const [snapshot] = await platformDb
    .insert(commercialSnapshots)
    .values({
      agreementId: agreement.id,
      snapshotKey,
      payload: {
        plan: {
          id: input.plan.id,
          code: input.plan.code,
          name: input.plan.name,
          features: input.plan.features,
          modules: input.plan.modules,
        },
        quote: values,
        capturedAt: new Date().toISOString(),
      },
    })
    .returning();

  const [document] = await platformDb
    .insert(commercialDocuments)
    .values({
      agreementId: agreement.id,
      documentType: "service_agreement",
      title: `${input.plan.name} service agreement`,
      status: "published",
      storageKey: snapshotKey,
      metadata: { contractNumber, signUrl },
    })
    .returning();

  const [version] = await platformDb
    .insert(commercialDocumentVersions)
    .values({
      documentId: document.id,
      version: "1",
      contentHash: snapshotKey,
      metadata: { agreementNumber, snapshotKey },
    })
    .returning();

  await platformDb.insert(commercialDocumentEvents).values({
    documentId: document.id,
    eventType: "published",
    metadata: { versionId: version.id, agreementNumber },
  });

  await platformDb.insert(contractSignatories).values({
    agreementId: agreement.id,
    name: input.adminName,
    email: input.adminEmail,
    role: "workspace_administrator",
    status: "awaiting_signature",
  });

  const now = new Date();
  let periodEnd: Date | null = null;
  if (input.quote.access?.interval === "monthly") {
    periodEnd = new Date(now);
    periodEnd.setMonth(periodEnd.getMonth() + 1);
  } else if (input.quote.access?.interval === "annual") {
    periodEnd = new Date(now);
    periodEnd.setFullYear(periodEnd.getFullYear() + 1);
  }

  const [subscription] = await platformDb
    .insert(subscriptions)
    .values({
      tenantId: input.tenantId,
      planId: input.plan.id,
      agreementId: agreement.id,
      status: "active",
      billingInterval: input.quote.access?.interval || "onboarding_only",
      currentPeriodStart: input.quote.access ? now : null,
      currentPeriodEnd: periodEnd,
      metadata: {
        agreementNumber,
        contractNumber,
        snapshotKey,
        isRecurring: Boolean(input.quote.access?.isRecurring),
      },
    })
    .returning();

  return {
    agreementId: agreement.id,
    subscriptionId: subscription.id,
    agreementNumber,
    contractNumber,
    contractStatus: "awaiting_signature",
    quoteId: snapshotKey,
    signUrl,
    signatoryName: input.adminName,
    signatoryEmail: input.adminEmail,
  };
}

/** Compensating rollback for the sequential platform writes. Neon HTTP cannot
 *  hold a session transaction, so a failed run removes its own registry rows. */
export async function cleanupProvisioningPlatformRows(input: {
  tenantId: string;
  adminEmail?: string | null;
}) {
  await ensureProvisioningMetadataSchema().catch(() => null);
  const email = String(input.adminEmail || "").trim().toLowerCase();
  if (email) {
    const authRows = await platformDb
      .select({ id: authUser.id })
      .from(authUser)
      .where(eq(authUser.email, email))
      .limit(1)
      .catch(() => []);
    const authId = authRows[0]?.id;
    if (authId) {
      await platformDb.delete(authSession).where(eq(authSession.userId, authId)).catch(() => null);
      await platformDb.delete(authAccount).where(eq(authAccount.userId, authId)).catch(() => null);
      await platformDb.delete(authUser).where(eq(authUser.id, authId)).catch(() => null);
    }
  }

  await platformDb.delete(auditLogs).where(eq(auditLogs.tenantId, input.tenantId)).catch(() => null);
  await platformDb.delete(notifications).where(eq(notifications.tenantId, input.tenantId)).catch(() => null);
  await platformDb
    .delete(platformInvoices)
    .where(eq(platformInvoices.tenantId, input.tenantId))
    .catch(() => null);
  await platformDb
    .delete(provisioningRuns)
    .where(eq(provisioningRuns.tenantId, input.tenantId))
    .catch(() => null);
  await platformDb
    .delete(tenantModules)
    .where(eq(tenantModules.tenantId, input.tenantId))
    .catch(() => null);

  const agreementIds = (
    await platformDb
      .select({ id: commercialAgreements.id })
      .from(commercialAgreements)
      .where(eq(commercialAgreements.tenantId, input.tenantId))
      .catch(() => [])
  ).map((row) => row.id);
  if (agreementIds.length) {
    const documentIds = (
      await platformDb
        .select({ id: commercialDocuments.id })
        .from(commercialDocuments)
        .where(inArray(commercialDocuments.agreementId, agreementIds))
        .catch(() => [])
    ).map((row) => row.id);

    if (documentIds.length) {
      await platformDb
        .delete(commercialDocumentEvents)
        .where(inArray(commercialDocumentEvents.documentId, documentIds))
        .catch(() => null);
      await platformDb
        .delete(commercialDocumentVersions)
        .where(inArray(commercialDocumentVersions.documentId, documentIds))
        .catch(() => null);
      await platformDb
        .delete(commercialDocuments)
        .where(inArray(commercialDocuments.id, documentIds))
        .catch(() => null);
    }
    await platformDb
      .delete(commercialSnapshots)
      .where(inArray(commercialSnapshots.agreementId, agreementIds))
      .catch(() => null);
    await platformDb
      .delete(contractSignatories)
      .where(inArray(contractSignatories.agreementId, agreementIds))
      .catch(() => null);
  }

  await platformDb
    .delete(subscriptions)
    .where(eq(subscriptions.tenantId, input.tenantId))
    .catch(() => null);
  await platformDb
    .delete(commercialAgreements)
    .where(eq(commercialAgreements.tenantId, input.tenantId))
    .catch(() => null);
  await platformDb.delete(tenants).where(eq(tenants.id, input.tenantId)).catch(() => null);
}
