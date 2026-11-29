import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { platformDb } from "@/lib/db";
import { loadPlatformIdentityByEmail, loadPlatformSession } from "@/lib/api/tenant-access";
import {
  auditLogs,
  notifications,
  platformInvoices,
  roles,
  subscriptionPlans,
  tenants,
  userRoles,
  users,
} from "@/lib/db/schema";
import { sendPlatformInvoiceWorkflowEmail } from "@/lib/email/notify";
import {
  cadenceLabel,
  commercialValuesForPlan,
  JOAN_PLAN_CATALOG,
  resolveProvisioningQuote,
  setupPhaseBreakdown,
  type AccessInterval,
  type CommercialPlanInput,
  type ProvisioningQuote,
} from "@/lib/provisioning-pricing";

export const DEFAULT_SUBSCRIPTION_PLANS = JOAN_PLAN_CATALOG.map(
  ({
    name,
    code,
    description,
    monthlyPrice,
    yearlyPrice,
    staffLimit,
    clientLimit,
    storageGb,
    supportLevel,
    sortOrder,
    features,
    modules,
  }) => ({
    name,
    code,
    description,
    monthlyPrice,
    yearlyPrice,
    staffLimit,
    clientLimit,
    storageGb,
    supportLevel,
    sortOrder,
    features,
    modules,
  }),
);

let platformBillingSchemaReady = false;

export async function ensurePlatformBillingSchema() {
  if (platformBillingSchemaReady) return;
  await platformDb.execute(sql`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`).catch(() => null);
  await platformDb.execute(sql`
    CREATE TABLE IF NOT EXISTS "subscription_plans" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      "deleted_at" timestamp,
      "name" text NOT NULL,
      "code" text NOT NULL UNIQUE,
      "description" text,
      "currency" text DEFAULT 'USD' NOT NULL,
      "monthly_price" numeric(14, 2) DEFAULT '0' NOT NULL,
      "yearly_price" numeric(14, 2) DEFAULT '0' NOT NULL,
      "staff_limit" integer DEFAULT 0 NOT NULL,
      "client_limit" integer DEFAULT 0 NOT NULL,
      "storage_gb" integer DEFAULT 0 NOT NULL,
      "features" jsonb DEFAULT '[]'::jsonb NOT NULL,
      "modules" jsonb DEFAULT '[]'::jsonb NOT NULL,
      "support_level" text DEFAULT 'standard' NOT NULL,
      "billing_cycle" text DEFAULT 'monthly' NOT NULL,
      "is_active" boolean DEFAULT true NOT NULL,
      "is_default" boolean DEFAULT false NOT NULL,
      "sort_order" integer DEFAULT 0 NOT NULL,
      "created_by" uuid
    )
  `);
  await platformDb.execute(sql`CREATE INDEX IF NOT EXISTS "subscription_plans_active_idx" ON "subscription_plans" ("is_active")`);
  await platformDb.execute(sql`
    CREATE TABLE IF NOT EXISTS "commercial_plans" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      "deleted_at" timestamp,
      "plan_id" uuid NOT NULL UNIQUE REFERENCES "subscription_plans"("id") ON DELETE CASCADE,
      "code" text NOT NULL UNIQUE,
      "name" text NOT NULL,
      "description" text,
      "currency" text DEFAULT 'USD' NOT NULL,
      "maintenance_percent" numeric(5, 2) DEFAULT '0' NOT NULL,
      "features" jsonb DEFAULT '[]'::jsonb NOT NULL,
      "modules" jsonb DEFAULT '[]'::jsonb NOT NULL,
      "is_active" boolean DEFAULT true NOT NULL,
      "display_order" integer DEFAULT 0 NOT NULL
    )
  `);
  await platformDb.execute(sql`CREATE INDEX IF NOT EXISTS "commercial_plans_is_active_idx" ON "commercial_plans" ("is_active")`);
  await platformDb.execute(sql`
    CREATE TABLE IF NOT EXISTS "plan_prices" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      "deleted_at" timestamp,
      "plan_id" uuid NOT NULL REFERENCES "commercial_plans"("id") ON DELETE CASCADE,
      "billing_interval" text NOT NULL,
      "amount" numeric(14, 2) NOT NULL,
      "currency" text DEFAULT 'USD' NOT NULL,
      "is_active" boolean DEFAULT true NOT NULL,
      "is_starting_price" boolean DEFAULT false NOT NULL,
      UNIQUE ("plan_id", "billing_interval")
    )
  `);
  await platformDb.execute(sql`CREATE INDEX IF NOT EXISTS "plan_prices_plan_id_idx" ON "plan_prices" ("plan_id")`);
  await platformDb.execute(sql`
    CREATE TABLE IF NOT EXISTS "plan_setup_items" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      "deleted_at" timestamp,
      "plan_id" uuid NOT NULL REFERENCES "commercial_plans"("id") ON DELETE CASCADE,
      "name" text NOT NULL,
      "description" text,
      "amount" numeric(14, 2) NOT NULL,
      "display_order" integer DEFAULT 0 NOT NULL
    )
  `);
  await platformDb.execute(sql`CREATE INDEX IF NOT EXISTS "plan_setup_items_plan_id_idx" ON "plan_setup_items" ("plan_id")`);
  await platformDb.execute(sql`
    CREATE TABLE IF NOT EXISTS "platform_invoices" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      "deleted_at" timestamp,
      "tenant_id" uuid REFERENCES "tenants"("id"),
      "plan_id" uuid REFERENCES "subscription_plans"("id"),
      "invoice_number" text NOT NULL UNIQUE,
      "status" text DEFAULT 'draft' NOT NULL,
      "currency" text DEFAULT 'USD' NOT NULL,
      "subtotal" numeric(14, 2) DEFAULT '0' NOT NULL,
      "tax" numeric(14, 2) DEFAULT '0' NOT NULL,
      "total" numeric(14, 2) DEFAULT '0' NOT NULL,
      "amount_paid" numeric(14, 2) DEFAULT '0' NOT NULL,
      "billing_email" text,
      "billing_name" text,
      "issued_at" timestamp DEFAULT now() NOT NULL,
      "due_at" timestamp NOT NULL,
      "paid_at" timestamp,
      "period_start" timestamp,
      "period_end" timestamp,
      "line_items" jsonb DEFAULT '[]'::jsonb NOT NULL,
      "notes" text,
      "metadata" jsonb DEFAULT '{}'::jsonb
    )
  `);
  await platformDb.execute(sql`CREATE INDEX IF NOT EXISTS "platform_invoice_tenant_idx" ON "platform_invoices" ("tenant_id")`);
  await platformDb.execute(sql`CREATE INDEX IF NOT EXISTS "platform_invoice_status_idx" ON "platform_invoices" ("status")`);
  await platformDb.execute(sql`CREATE INDEX IF NOT EXISTS "platform_invoice_due_idx" ON "platform_invoices" ("due_at")`);
  await platformDb.execute(sql`
    CREATE TABLE IF NOT EXISTS "retainer_plans" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
      "created_at" timestamp DEFAULT now() NOT NULL,
      "updated_at" timestamp DEFAULT now() NOT NULL,
      "deleted_at" timestamp,
      "name" text NOT NULL,
      "code" text NOT NULL UNIQUE,
      "description" text,
      "currency" text DEFAULT 'USD' NOT NULL,
      "monthly_fee" numeric(14, 2) DEFAULT '0' NOT NULL,
      "setup_fee" numeric(14, 2) DEFAULT '0' NOT NULL,
      "response_sla_hours" integer DEFAULT 24 NOT NULL,
      "included_hours" integer DEFAULT 0 NOT NULL,
      "overage_rate" numeric(14, 2) DEFAULT '0' NOT NULL,
      "features" jsonb DEFAULT '[]'::jsonb NOT NULL,
      "is_active" boolean DEFAULT true NOT NULL,
      "is_default" boolean DEFAULT false NOT NULL,
      "sort_order" integer DEFAULT 0 NOT NULL,
      "created_by" uuid
    )
  `);
  await platformDb.execute(sql`CREATE INDEX IF NOT EXISTS "retainer_plans_active_idx" ON "retainer_plans" ("is_active")`);
  platformBillingSchemaReady = true;
}

export async function requireSuperAdmin(request: NextRequest) {
  const session = await loadPlatformSession(request.headers);
  if (!session?.user?.email) {
    return { ok: false as const, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  // Platform authority comes from one active main-branch identity resolved by
  // the verified Better Auth session email. Duplicate/inactive identities fail
  // closed; branch roles are never accepted as super-admin authority.
  const identity = await loadPlatformIdentityByEmail(session.user.email);
  if (!identity?.roles.includes("super_admin")) {
    return { ok: false as const, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  return { ok: true as const, user: identity.user };
}

export async function ensureDefaultSubscriptionPlans(createdBy?: string | null) {
  await ensurePlatformBillingSchema();
  const existing = await platformDb.execute(sql`SELECT id FROM subscription_plans WHERE deleted_at IS NULL LIMIT 1`) as any;
  if ((existing.rows || []).length) return;

  for (const [index, plan] of DEFAULT_SUBSCRIPTION_PLANS.entries()) {
    await platformDb.execute(sql`
      INSERT INTO subscription_plans (
        name, code, description, monthly_price, yearly_price, staff_limit, client_limit,
        storage_gb, support_level, sort_order, features, modules, is_active, is_default, created_by
      )
      VALUES (
        ${plan.name}, ${plan.code}, ${plan.description}, ${plan.monthlyPrice}, ${plan.yearlyPrice},
        ${plan.staffLimit}, ${plan.clientLimit}, ${plan.storageGb}, ${plan.supportLevel}, ${plan.sortOrder},
        ${JSON.stringify(plan.features)}::jsonb, ${JSON.stringify(plan.modules)}::jsonb, true, ${index === 1}, ${createdBy || null}
      )
      ON CONFLICT (code) DO UPDATE SET
        name = EXCLUDED.name,
        description = EXCLUDED.description,
        monthly_price = EXCLUDED.monthly_price,
        yearly_price = EXCLUDED.yearly_price,
        staff_limit = EXCLUDED.staff_limit,
        client_limit = EXCLUDED.client_limit,
        storage_gb = EXCLUDED.storage_gb,
        support_level = EXCLUDED.support_level,
        sort_order = EXCLUDED.sort_order,
        features = EXCLUDED.features,
        modules = EXCLUDED.modules,
        is_active = true,
        updated_at = now()
    `);
  }
}

/**
 * Seeds the commercial catalogue from the legacy plan table. Existing rows are
 * updated, never duplicated, so changing a plan price in the console still
 * changes the public price and the provisioning invoice together.
 */
export async function ensureCommercialCatalog() {
  await ensureDefaultSubscriptionPlans();
  const plans = await platformDb
    .select()
    .from(subscriptionPlans)
    .where(isNull(subscriptionPlans.deletedAt))
    .orderBy(subscriptionPlans.sortOrder);

  for (const plan of plans) {
    const values = commercialValuesForPlan(plan.code);
    await platformDb.execute(sql`
      INSERT INTO commercial_plans (
        plan_id, code, name, description, currency, maintenance_percent,
        features, modules, is_active, display_order
      )
      VALUES (
        ${plan.id}, ${plan.code}, ${plan.name}, ${plan.description || null}, ${plan.currency || "USD"},
        ${values.maintenancePercent}, ${JSON.stringify(plan.features ?? [])}::jsonb,
        ${JSON.stringify(plan.modules ?? [])}::jsonb, ${plan.isActive !== false}, ${plan.sortOrder || 0}
      )
      ON CONFLICT (code) DO UPDATE SET
        plan_id = EXCLUDED.plan_id,
        name = EXCLUDED.name,
        description = EXCLUDED.description,
        currency = EXCLUDED.currency,
        maintenance_percent = EXCLUDED.maintenance_percent,
        features = EXCLUDED.features,
        modules = EXCLUDED.modules,
        is_active = EXCLUDED.is_active,
        display_order = EXCLUDED.display_order,
        deleted_at = NULL,
        updated_at = now()
    `);

    const rows = await platformDb.execute(sql`SELECT id FROM commercial_plans WHERE code = ${plan.code} LIMIT 1`) as any;
    const commercialId = rows.rows?.[0]?.id as string | undefined;
    if (!commercialId) continue;

    await platformDb.execute(sql`DELETE FROM plan_prices WHERE plan_id = ${commercialId}`);
    const maintenanceAmount = (Number(values.perpetualAmount) * Number(values.maintenancePercent)) / 100;
    const prices = [
      { interval: "monthly", amount: plan.monthlyPrice, starting: true },
      { interval: "annual", amount: plan.yearlyPrice, starting: false },
      { interval: "perpetual", amount: values.perpetualAmount, starting: false },
      { interval: "implementation", amount: values.setupAmount, starting: false },
      { interval: "maintenance", amount: maintenanceAmount.toFixed(2), starting: false },
    ];
    for (const price of prices) {
      if (Number(price.amount) <= 0) continue;
      await platformDb.execute(sql`
        INSERT INTO plan_prices (plan_id, billing_interval, amount, currency, is_active, is_starting_price)
        VALUES (${commercialId}, ${price.interval}, ${price.amount}, ${plan.currency || "USD"}, true, ${price.starting})
        ON CONFLICT (plan_id, billing_interval) DO UPDATE SET
          amount = EXCLUDED.amount,
          currency = EXCLUDED.currency,
          is_active = true,
          is_starting_price = EXCLUDED.is_starting_price,
          deleted_at = NULL,
          updated_at = now()
      `);
    }

    await platformDb.execute(sql`DELETE FROM plan_setup_items WHERE plan_id = ${commercialId}`);
    for (const [index, item] of setupPhaseBreakdown(values.setupAmount).entries()) {
      await platformDb.execute(sql`
        INSERT INTO plan_setup_items (plan_id, name, description, amount, display_order)
        VALUES (${commercialId}, ${item.name}, ${item.description || null}, ${item.amount}, ${index})
      `);
    }
  }
}

type CommercialPlanRow = {
  id: string;
  plan_id: string;
  code: string;
  name: string;
  description: string | null;
  currency: string;
  maintenance_percent: string;
  staff_limit: number;
  client_limit: number;
  storage_gb: number;
  support_level: string;
  features: unknown;
  modules: unknown;
  is_active: boolean;
  display_order: number;
};

type CommercialPriceRow = {
  plan_id: string;
  billing_interval: string;
  amount: string;
  currency: string;
  is_active: boolean;
  is_starting_price: boolean;
};

type CommercialSetupRow = {
  plan_id: string;
  name: string;
  description: string | null;
  amount: string;
  display_order: number;
};

function asArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((entry) => String(entry)) : [];
}

/** Loads the single commercial source used by public pricing and provisioning. */
export async function getProvisioningCatalog() {
  await ensureCommercialCatalog();
  const [planResult, priceResult, setupResult] = await Promise.all([
    platformDb.execute(sql`
      SELECT cp.id, cp.plan_id, cp.code, cp.name, cp.description, cp.currency,
             cp.maintenance_percent, cp.features, cp.modules, cp.is_active, cp.display_order,
             sp.staff_limit, sp.client_limit, sp.storage_gb, sp.support_level
      FROM commercial_plans cp
      JOIN subscription_plans sp ON sp.id = cp.plan_id
      WHERE cp.deleted_at IS NULL AND sp.deleted_at IS NULL
      ORDER BY cp.display_order
    `) as Promise<any>,
    platformDb.execute(sql`
      SELECT plan_id, billing_interval, amount, currency, is_active, is_starting_price
      FROM plan_prices WHERE deleted_at IS NULL AND is_active = true
    `) as Promise<any>,
    platformDb.execute(sql`
      SELECT plan_id, name, description, amount, display_order
      FROM plan_setup_items WHERE deleted_at IS NULL ORDER BY display_order
    `) as Promise<any>,
  ]);

  const planRows = (planResult.rows || []) as CommercialPlanRow[];
  const priceRows = (priceResult.rows || []) as CommercialPriceRow[];
  const setupRows = (setupResult.rows || []) as CommercialSetupRow[];

  return planRows.map((row) => ({
    id: row.plan_id,
    commercialId: row.id,
    code: row.code,
    name: row.name,
    description: row.description || "",
    currency: row.currency || "USD",
    isActive: row.is_active !== false,
    features: asArray(row.features),
    modules: asArray(row.modules),
    maintenancePercent: row.maintenance_percent,
    staffLimit: row.staff_limit,
    clientLimit: row.client_limit,
    storageGb: row.storage_gb,
    supportLevel: row.support_level,
    prices: priceRows
      .filter((price) => price.plan_id === row.id)
      .map((price) => ({
        billingInterval: price.billing_interval,
        amount: price.amount,
        currency: price.currency,
        isActive: price.is_active !== false,
        isStartingPrice: price.is_starting_price,
      })),
    setupItems: setupRows
      .filter((item) => item.plan_id === row.id)
      .map((item) => ({
        name: item.name,
        description: item.description,
        amount: item.amount,
        displayOrder: item.display_order,
      })),
  }));
}

export async function resolveCommercialPlan(planRef: string) {
  const catalog = await getProvisioningCatalog();
  const normalized = String(planRef || "").trim().toLowerCase();
  return (
    catalog.find(
      (plan) =>
        plan.code.toLowerCase() === normalized ||
        plan.name.toLowerCase() === normalized ||
        plan.id.toLowerCase() === normalized,
    ) || catalog.find((plan) => plan.isActive) || null
  );
}

export async function listSubscriptionPlans(includeInactive = false) {
  await ensureDefaultSubscriptionPlans();
  const base = platformDb.select().from(subscriptionPlans);
  return (includeInactive ? base : base.where(eq(subscriptionPlans.isActive, true))).orderBy(subscriptionPlans.sortOrder, subscriptionPlans.monthlyPrice);
}

export async function ensureDefaultRetainerPlans(createdBy?: string | null) {
  await ensurePlatformBillingSchema();
  const result = await platformDb.execute(sql`SELECT id FROM retainer_plans WHERE deleted_at IS NULL LIMIT 1`) as any;
  if ((result.rows || []).length) return;

  const retainers = [
    {
      name: "Essential Support Retainer",
      code: "essential_support",
      description: "Baseline production support for small facilities that need monitored issue response and monthly advisory.",
      monthlyFee: "299.00",
      setupFee: "0.00",
      responseSlaHours: 24,
      includedHours: 6,
      overageRate: "65.00",
      features: ["Email support", "Monthly health review", "Bug triage", "Patch guidance"],
      isDefault: true,
      sortOrder: 1,
    },
    {
      name: "Priority Operations Retainer",
      code: "priority_operations",
      description: "Priority maintenance for active hospitals with faster response, workflow support, and release coordination.",
      monthlyFee: "799.00",
      setupFee: "250.00",
      responseSlaHours: 8,
      includedHours: 18,
      overageRate: "85.00",
      features: ["Priority support", "Workflow optimization", "Integration checks", "Quarterly training"],
      isDefault: false,
      sortOrder: 2,
    },
    {
      name: "Enterprise Reliability Retainer",
      code: "enterprise_reliability",
      description: "High-touch operational support for large tenants with strict SLA, incident support, and executive reporting.",
      monthlyFee: "1999.00",
      setupFee: "750.00",
      responseSlaHours: 2,
      includedHours: 50,
      overageRate: "120.00",
      features: ["2-hour SLA", "Incident bridge", "Dedicated success engineer", "Executive reports"],
      isDefault: false,
      sortOrder: 3,
    },
    {
      name: "Compliance Plus Retainer",
      code: "compliance_plus",
      description: "Governance-focused retainer for audits, backups, policy reviews, and security posture improvements.",
      monthlyFee: "1499.00",
      setupFee: "500.00",
      responseSlaHours: 4,
      includedHours: 32,
      overageRate: "110.00",
      features: ["Compliance reviews", "Backup verification", "Security audits", "Policy advisory"],
      isDefault: false,
      sortOrder: 4,
    },
  ];

  for (const retainer of retainers) {
    await platformDb.execute(sql`
      INSERT INTO retainer_plans (
        name, code, description, monthly_fee, setup_fee, response_sla_hours,
        included_hours, overage_rate, features, is_active, is_default, sort_order, created_by
      )
      VALUES (
        ${retainer.name}, ${retainer.code}, ${retainer.description}, ${retainer.monthlyFee},
        ${retainer.setupFee}, ${retainer.responseSlaHours}, ${retainer.includedHours},
        ${retainer.overageRate}, ${JSON.stringify(retainer.features)}::jsonb, true,
        ${retainer.isDefault}, ${retainer.sortOrder}, ${createdBy || null}
      )
      ON CONFLICT (code) DO NOTHING
    `);
  }
}

export async function listRetainerPlans(includeInactive = false) {
  await ensureDefaultRetainerPlans();
  const result = await platformDb.execute(sql`
    SELECT
      rp.*,
      coalesce(count(t.id) FILTER (
        WHERE t.is_active = true
          AND t.deleted_at IS NULL
          AND (
            t.metadata->>'retainerPlanId' = rp.id::text OR
            t.metadata->>'retainerPlanCode' = rp.code
          )
      ), 0)::int AS active_tenants
    FROM retainer_plans rp
    LEFT JOIN tenants t ON true
    WHERE rp.deleted_at IS NULL
      AND (${includeInactive} = true OR rp.is_active = true)
    GROUP BY rp.id
    ORDER BY rp.sort_order, rp.monthly_fee
  `) as any;
  return result.rows || [];
}

export async function createRetainerPlan(input: {
  name: string;
  code: string;
  description?: string;
  currency: string;
  monthlyFee: number;
  setupFee: number;
  responseSlaHours: number;
  includedHours: number;
  overageRate: number;
  features: string[];
  isActive: boolean;
  isDefault: boolean;
  sortOrder: number;
  createdBy?: string | null;
}) {
  await ensureDefaultRetainerPlans(input.createdBy);
  if (input.isDefault) {
    await platformDb.execute(sql`UPDATE retainer_plans SET is_default = false, updated_at = now() WHERE is_default = true`);
  }
  const result = await platformDb.execute(sql`
    INSERT INTO retainer_plans (
      name, code, description, currency, monthly_fee, setup_fee, response_sla_hours,
      included_hours, overage_rate, features, is_active, is_default, sort_order, created_by
    )
    VALUES (
      ${input.name}, ${input.code}, ${input.description || null}, ${input.currency},
      ${input.monthlyFee.toFixed(2)}, ${input.setupFee.toFixed(2)}, ${input.responseSlaHours},
      ${input.includedHours}, ${input.overageRate.toFixed(2)}, ${JSON.stringify(input.features)}::jsonb,
      ${input.isActive}, ${input.isDefault}, ${input.sortOrder}, ${input.createdBy || null}
    )
    RETURNING *
  `) as any;
  return result.rows?.[0];
}

export async function resolvePlan(planRef: string) {
  await ensureDefaultSubscriptionPlans();
  const normalized = planRef.trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(normalized);
  const planPredicates = [
    eq(subscriptionPlans.code, normalized),
    ilike(subscriptionPlans.name, normalized),
    ...(isUuid ? [eq(subscriptionPlans.id, normalized)] : []),
  ];
  const [plan] = await platformDb
    .select()
    .from(subscriptionPlans)
    .where(
      and(
        isNull(subscriptionPlans.deletedAt),
        or(...planPredicates),
      ),
    )
    .limit(1);

  if (plan) return plan;
  const [fallback] = await platformDb.select().from(subscriptionPlans).where(eq(subscriptionPlans.isDefault, true)).limit(1);
  return fallback;
}

function invoiceNumber(prefix: string) {
  const now = new Date();
  return `${prefix}-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-${crypto
    .randomUUID()
    .slice(0, 8)
    .toUpperCase()}`;
}

function subscriptionPeriodEnd(interval: AccessInterval, now: Date) {
  const end = new Date(now);
  if (interval === "annual") end.setFullYear(end.getFullYear() + 1);
  else if (interval === "monthly") end.setMonth(end.getMonth() + 1);
  else return null;
  return end;
}

/** The mandatory one-time onboarding invoice. Email is sent separately so the
 *  single billing statement can include both invoices once all are raised. */
async function createTenantSetupInvoice(input: {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  plan: CommercialPlanInput;
  quote: ProvisioningQuote;
  adminUserId?: string | null;
  commercial?: {
    agreementId?: string | null;
    subscriptionId?: string | null;
    quoteId?: string | null;
  };
}) {
  const now = new Date();
  const dueAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const amount = input.quote.setup.amount;
  const items = input.quote.setup.items.length
    ? input.quote.setup.items
    : setupPhaseBreakdown(amount);
  const lineItems = items.map((item) => ({
    description: `${item.name}${item.description ? ` — ${item.description}` : ""}`,
    quantity: 1,
    unitPrice: item.amount,
    total: item.amount,
  }));

  const [invoice] = await platformDb.insert(platformInvoices).values({
    tenantId: input.tenantId,
    planId: input.plan.id,
    agreementId: input.commercial?.agreementId || null,
    subscriptionId: input.commercial?.subscriptionId || null,
    quoteId: input.commercial?.quoteId || null,
    invoiceNumber: invoiceNumber("SET"),
    status: "sent",
    currency: input.quote.setup.currency,
    subtotal: amount,
    tax: "0",
    total: amount,
    amountPaid: "0",
    billingName: input.tenantName,
    issuedAt: now,
    dueAt,
    lineItems,
    metadata: {
      kind: "tenant_setup",
      tenantSlug: input.tenantSlug,
      planCode: input.plan.code,
      billingInterval: "implementation",
      setupItems: items,
      agreementId: input.commercial?.agreementId || null,
      subscriptionId: input.commercial?.subscriptionId || null,
      quoteId: input.commercial?.quoteId || null,
    },
  }).returning();

  if (input.adminUserId) {
    await platformDb.insert(notifications).values({
      tenantId: input.tenantId,
      userId: input.adminUserId,
      type: "platform_invoice",
      title: "Onboarding invoice issued",
      message: `Invoice ${invoice.invoiceNumber} for ${input.plan.name} onboarding is ${invoice.status} and due ${dueAt.toLocaleDateString()}.`,
      metadata: {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        total: amount,
        status: invoice.status,
        tenantSlug: input.tenantSlug,
        actionUrl: `/billing/platform-invoices/${invoice.id}`,
      },
    }).catch(() => null);
  }

  return invoice;
}

/** The optional access invoice: monthly, annual or one-off perpetual licence. */
export async function createTenantSubscriptionInvoice(input: {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  plan: CommercialPlanInput;
  quote: ProvisioningQuote;
  adminUserId?: string | null;
  commercial?: {
    agreementId?: string | null;
    subscriptionId?: string | null;
    quoteId?: string | null;
  };
}) {
  const access = input.quote.access;
  if (!access) return null;

  const now = new Date();
  const dueAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const periodEnd = subscriptionPeriodEnd(access.interval, now);
  const amount = access.amount;
  const cycle = cadenceLabel(access.interval);

  const [invoice] = await platformDb.insert(platformInvoices).values({
    tenantId: input.tenantId,
    planId: input.plan.id,
    agreementId: input.commercial?.agreementId || null,
    subscriptionId: input.commercial?.subscriptionId || null,
    quoteId: input.commercial?.quoteId || null,
    invoiceNumber: invoiceNumber(access.interval === "perpetual" ? "LIC" : "SUB"),
    status: "sent",
    currency: access.currency,
    subtotal: amount,
    tax: "0",
    total: amount,
    amountPaid: "0",
    billingName: input.tenantName,
    issuedAt: now,
    dueAt,
    periodStart: now,
    periodEnd,
    lineItems: [
      {
        description: `${input.plan.name} ${cycle.toLowerCase()}`,
        quantity: 1,
        unitPrice: amount,
        total: amount,
      },
    ],
    metadata: {
      kind: "tenant_subscription",
      tenantSlug: input.tenantSlug,
      planCode: input.plan.code,
      billingInterval: access.interval,
      isRecurring: access.isRecurring,
      agreementId: input.commercial?.agreementId || null,
      subscriptionId: input.commercial?.subscriptionId || null,
      quoteId: input.commercial?.quoteId || null,
    },
  }).returning();

  if (input.adminUserId) {
    await platformDb.insert(notifications).values({
      tenantId: input.tenantId,
      userId: input.adminUserId,
      type: "platform_invoice",
      title: `${cycle} invoice issued`,
      message: `Invoice ${invoice.invoiceNumber} for ${input.plan.name} is ${invoice.status} and due ${dueAt.toLocaleDateString()}.`,
      metadata: {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        total: amount,
        status: invoice.status,
        tenantSlug: input.tenantSlug,
        actionUrl: `/billing/platform-invoices/${invoice.id}`,
      },
    }).catch(() => null);
  }

  return invoice;
}

/**
 * Creates both commercial invoices before any email is rendered, so the rich
 * provisioning record and the standalone billing statement can quote both
 * invoice numbers. Email delivery stays advisory and is handled by the caller.
 */
export async function createProvisioningInvoices(input: {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  plan: CommercialPlanInput;
  quote: ProvisioningQuote;
  adminUserId?: string | null;
  commercial?: {
    agreementId?: string | null;
    subscriptionId?: string | null;
    quoteId?: string | null;
  };
}) {
  const setupInvoice = await createTenantSetupInvoice(input);
  const subscriptionInvoice = await createTenantSubscriptionInvoice(input);
  return { setupInvoice, subscriptionInvoice };
}

/** Data shared by the provisioning report, internal copy and invoice mail. */
export function provisioningEmailData(input: {
  tenantName: string;
  tenantSlug: string;
  plan: CommercialPlanInput;
  quote: ProvisioningQuote;
  setupInvoice: { invoiceNumber: string; dueAt: Date | string };
  subscriptionInvoice?: { invoiceNumber: string; dueAt: Date | string; periodEnd?: Date | string | null } | null;
  adminUserId?: string | null;
  adminName?: string;
  adminEmail?: string;
  portalUrl?: string;
  enabledModules?: string[];
  departments?: string[];
  runId?: string;
  requestedBy?: string;
  address?: string;
  city?: string;
  country?: string;
  phone?: string;
  website?: string;
  logoUrl?: string;
  hospitalType?: string;
  onboardingImpacts?: string[];
  agreementNumber?: string;
  contractNumber?: string;
  contractStatus?: string;
  signatoryName?: string;
  signatoryEmail?: string;
  signUrl?: string;
  createdBy?: string | null;
}) {
  const { quote, plan } = input;
  const access = quote.access;
  const maintenance = access?.maintenance || null;
  const nextInvoice = access?.interval === "annual"
    ? new Date(new Date(input.subscriptionInvoice?.dueAt || Date.now()).getTime() + 365 * 24 * 60 * 60 * 1000).toISOString()
    : access?.interval === "monthly"
      ? new Date(new Date(input.subscriptionInvoice?.dueAt || Date.now()).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()
      : null;

  return {
    hospitalName: input.tenantName,
    hospitalSlug: input.tenantSlug,
    hospitalType: input.hospitalType || "hospital",
    workspaceName: input.tenantName,
    workspaceSlug: input.tenantSlug,
    administratorName: input.adminName || input.requestedBy || "Workspace administrator",
    administratorEmail: input.adminEmail || "",
    portalUrl: input.portalUrl || "",
    address: [input.address, input.city, input.country].filter(Boolean).join(", "),
    phone: input.phone || "",
    website: input.website || "",
    logoUrl: input.logoUrl || "",
    planName: plan.name,
    planCode: plan.code,
    planFeatures: plan.features,
    benefits: plan.features,
    enabledModules: input.enabledModules || plan.modules,
    departments: input.departments || [],
    runId: input.runId || "",
    provisioningId: input.runId || "",
    requestedBy: input.requestedBy || "",
    currency: quote.setup.currency,
    billingCurrency: quote.setup.currency,
    setupAmount: quote.setup.amount,
    onboardingAmount: quote.setup.amount,
    setupCurrency: quote.setup.currency,
    setupInvoiceNumber: input.setupInvoice.invoiceNumber,
    onboardingInvoiceNumber: input.setupInvoice.invoiceNumber,
    invoiceNumber: input.setupInvoice.invoiceNumber,
    setupDueDate: new Date(input.setupInvoice.dueAt).toISOString(),
    dueDate: new Date(input.setupInvoice.dueAt).toISOString(),
    setupPhases: quote.setup.items.length ? quote.setup.items : setupPhaseBreakdown(quote.setup.amount),
    paymentTerms: "Payment due within 14 days of issue",
    billingInterval: access?.interval || "",
    cadence: access?.interval || "",
    subscriptionAmount: access?.amount || "0.00",
    subscriptionCurrency: access?.currency || quote.setup.currency,
    subscriptionInvoiceNumber: input.subscriptionInvoice?.invoiceNumber || "",
    subscriptionDueDate: input.subscriptionInvoice
      ? new Date(input.subscriptionInvoice.dueAt).toISOString()
      : "",
    periodEndsOn: input.subscriptionInvoice?.periodEnd
      ? new Date(input.subscriptionInvoice.periodEnd).toISOString()
      : "",
    subscriptionPeriodEnd: input.subscriptionInvoice?.periodEnd
      ? new Date(input.subscriptionInvoice.periodEnd).toISOString()
      : "",
    nextInvoiceOn: nextInvoice || "",
    maintenancePercent: maintenance ? maintenance.percent : "",
    maintenanceAmount: maintenance ? maintenance.amount : "",
    autoRenews: access?.isRecurring || false,
    clientLimit: String(plan.clientLimit ?? ""),
    patientLimit: String(plan.clientLimit ?? ""),
    staffLimit: String(plan.staffLimit ?? ""),
    agreementNumber: input.agreementNumber || "",
    contractNumber: input.contractNumber || "",
    contractStatus: input.contractStatus || "",
    signatoryName: input.signatoryName || input.adminName || "",
    signatoryEmail: input.signatoryEmail || input.adminEmail || "",
    signUrl: input.signUrl || "",
    onboardingImpacts: input.onboardingImpacts || [
      "Confirm department and role structure with your administrator.",
      "Import and reconcile existing records with your care team.",
      "Train staff on the workflows enabled for your edition.",
      "Review go-live progress with your Joan onboarding contact.",
    ],
    cancellationHeadline: "Either party may end the service with written notice.",
    cancellationRequirements: [
      "Send written notice to the support address below.",
      "Settle invoices issued before the notice period ends.",
      "Export any records you need before access is closed.",
    ],
    cancellationEffects: [
      "Access continues until the end of the paid period.",
      "Data remains available for the agreed retention window.",
      "Onboarding fees already delivered are non-refundable.",
    ],
    supportEmail: "support@joanhealth.tech",
    adminUserId: input.adminUserId || "",
    createdBy: input.createdBy || "",
  };
}

/** Sends the single Zyraos-style billing statement for both invoices. */
export async function sendProvisioningInvoiceStatement(input: {
  tenantId: string;
  tenantSlug: string;
  billingEmail?: string | null;
  adminUserId?: string | null;
  data: Record<string, any>;
}) {
  return sendPlatformInvoiceWorkflowEmail({
    tenantId: input.tenantId,
    slug: input.tenantSlug,
    billingEmail: input.billingEmail,
    userId: input.adminUserId,
    event: "platform.invoice.created",
    data: input.data,
  });
}

export async function createPlatformInvoice(input: {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  planId?: string | null;
  billingEmail?: string | null;
  billingName?: string | null;
  status?: string;
  currency: string;
  lineItems: Array<{ description: string; quantity: number; unitPrice: number }>;
  tax?: number;
  dueAt: Date;
  periodStart?: Date | null;
  periodEnd?: Date | null;
  notes?: string | null;
  kind?: string;
  createdBy?: string | null;
}) {
  await ensureDefaultSubscriptionPlans();
  const now = new Date();
  const subtotal = input.lineItems.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0), 0);
  const tax = Number(input.tax || 0);
  const total = subtotal + tax;
  const invoiceNumber = `INV-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const lineItems = input.lineItems.map((item) => ({
    description: item.description,
    quantity: Number(item.quantity || 0),
    unitPrice: Number(item.unitPrice || 0).toFixed(2),
    total: (Number(item.quantity || 0) * Number(item.unitPrice || 0)).toFixed(2),
  }));

  const [invoice] = await platformDb.insert(platformInvoices).values({
    tenantId: input.tenantId,
    planId: input.planId || null,
    invoiceNumber,
    status: input.status || "sent",
    currency: input.currency || "USD",
    subtotal: subtotal.toFixed(2),
    tax: tax.toFixed(2),
    total: total.toFixed(2),
    amountPaid: "0",
    billingEmail: input.billingEmail || null,
    billingName: input.billingName || input.tenantName,
    issuedAt: now,
    dueAt: input.dueAt,
    periodStart: input.periodStart || null,
    periodEnd: input.periodEnd || null,
    lineItems,
    notes: input.notes || null,
    metadata: {
      kind: input.kind || "manual_platform_invoice",
      tenantSlug: input.tenantSlug,
      createdBy: input.createdBy || null,
    },
  }).returning();

  const tenant = await platformDb.query.tenants.findFirst({ where: eq(tenants.id, input.tenantId) }).catch(() => null as any);
  const adminUser = await platformDb.query.users.findFirst({
    where: and(
      eq(users.tenantId, input.tenantId),
      tenant?.adminUserId ? or(eq(users.role, "hospital_admin"), eq(users.id, tenant.adminUserId)) : eq(users.role, "hospital_admin"),
    ),
  }).catch(() => null as any);

  if (adminUser?.id) {
    await platformDb.insert(notifications).values({
      tenantId: input.tenantId,
      userId: adminUser.id,
      type: "platform_invoice",
      title: "Platform invoice issued",
      message: `Invoice ${invoice.invoiceNumber} for ${input.currency} ${total.toFixed(2)} is due ${input.dueAt.toLocaleDateString()}.`,
      metadata: { invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, total: total.toFixed(2), status: invoice.status, tenantSlug: input.tenantSlug, actionUrl: `/billing/platform-invoices/${invoice.id}` },
    }).catch(() => null);
  }

  if (input.billingEmail || adminUser?.id) {
    await sendPlatformInvoiceWorkflowEmail({
      tenantId: input.tenantId,
      slug: input.tenantSlug,
      billingEmail: input.billingEmail,
      userId: adminUser?.id,
      event: "platform.invoice.created",
      data: {
        invoiceNumber: invoice.invoiceNumber,
        amount: `${input.currency} ${total.toFixed(2)}`,
        dueDate: input.dueAt.toLocaleDateString(),
      },
    }).catch(() => null);
  }

  await auditPlatformBilling(input.createdBy, "platform_invoice.created", invoice.id, { invoiceNumber, tenantId: input.tenantId, total });
  return invoice;
}

export async function getPlatformBillingPayload() {
  await ensureDefaultSubscriptionPlans();
  const now = new Date();
  const [stats] = await platformDb.select({
    invoices: sql<number>`count(*)`,
    open: sql<number>`count(case when ${platformInvoices.status} in ('sent', 'overdue', 'draft') then 1 end)`,
    paid: sql<number>`count(case when ${platformInvoices.status} = 'paid' then 1 end)`,
    overdue: sql<number>`count(case when ${platformInvoices.status} != 'paid' and ${platformInvoices.dueAt} < ${now} then 1 end)`,
    totalBilled: sql<string>`coalesce(sum(${platformInvoices.total}), 0)`,
    totalPaid: sql<string>`coalesce(sum(${platformInvoices.amountPaid}), 0)`,
  }).from(platformInvoices);

  const invoices = await platformDb
    .select({
      id: platformInvoices.id,
      invoiceNumber: platformInvoices.invoiceNumber,
      status: platformInvoices.status,
      currency: platformInvoices.currency,
      subtotal: platformInvoices.subtotal,
      tax: platformInvoices.tax,
      total: platformInvoices.total,
      amountPaid: platformInvoices.amountPaid,
      dueAt: platformInvoices.dueAt,
      issuedAt: platformInvoices.issuedAt,
      billingEmail: platformInvoices.billingEmail,
      billingName: platformInvoices.billingName,
      lineItems: platformInvoices.lineItems,
      tenant: { id: tenants.id, name: tenants.name, slug: tenants.slug, plan: tenants.plan },
      plan: { id: subscriptionPlans.id, name: subscriptionPlans.name, code: subscriptionPlans.code },
    })
    .from(platformInvoices)
    .leftJoin(tenants, eq(tenants.id, platformInvoices.tenantId))
    .leftJoin(subscriptionPlans, eq(subscriptionPlans.id, platformInvoices.planId))
    .orderBy(desc(platformInvoices.issuedAt))
    .limit(100);

  const tenantRows = await platformDb
    .select({
      id: tenants.id,
      name: tenants.name,
      slug: tenants.slug,
      plan: tenants.plan,
      contactEmail: tenants.contactEmail,
      isActive: tenants.isActive,
    })
    .from(tenants)
    .where(isNull(tenants.deletedAt))
    .orderBy(tenants.name);

  const planRows = await listSubscriptionPlans(true);

  return { generatedAt: now.toISOString(), stats, invoices, tenants: tenantRows, plans: planRows };
}

export async function auditPlatformBilling(userId: string | null | undefined, action: string, entityId: string, metadata: any = {}) {
  await platformDb.insert(auditLogs).values({
    userId: userId || null,
    action,
    entity: "platform_billing",
    entityId,
    metadata,
  }).catch(() => null);
}
