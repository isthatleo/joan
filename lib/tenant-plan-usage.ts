import { and, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { db, platformDb } from "@/lib/db";
import { patients, platformInvoices, roles, subscriptionPlans, tenants, userRoles, users } from "@/lib/db/schema";
import { DEFAULT_SUBSCRIPTION_PLANS, ensureDefaultSubscriptionPlans, resolvePlan } from "@/lib/platform-billing";
import { bytesToGb, getTenantStorageUsageBytes } from "@/lib/tenant-storage-usage";
import { sendTenantRoleWorkflowEmail } from "@/lib/email/notify";

const PATIENT_ROLE_TOKENS = ["patient", "guardian"];

function normalizeRole(value?: string | null) {
  return String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function normalizePlanCode(value?: string | null) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
}

function roundUsage(value: number) {
  return Math.round((Number(value || 0) + Number.EPSILON) * 1000) / 1000;
}

function catalogPlanByCode(code?: string | null) {
  const normalized = normalizePlanCode(code);
  if (!normalized) return null;
  return DEFAULT_SUBSCRIPTION_PLANS.find((plan) => normalizePlanCode(plan.code) === normalized) || null;
}

function defaultCatalogPlan() {
  return DEFAULT_SUBSCRIPTION_PLANS.find((plan) => plan.code === "growth_practice") || DEFAULT_SUBSCRIPTION_PLANS[0];
}

function buildPlanFromCatalog(plan: typeof DEFAULT_SUBSCRIPTION_PLANS[number]) {
  return {
    id: `catalog:${plan.code}`,
    name: plan.name,
    code: plan.code,
    description: plan.description,
    monthlyPrice: plan.monthlyPrice,
    yearlyPrice: plan.yearlyPrice,
    staffLimit: plan.staffLimit,
    clientLimit: plan.clientLimit,
    storageGb: plan.storageGb,
    supportLevel: plan.supportLevel,
    sortOrder: plan.sortOrder,
    features: plan.features,
    modules: plan.modules,
    source: "catalog" as const,
  };
}

function buildPlanFromRecord(plan: any, source: "invoice" | "tenant" | "catalog") {
  return {
    id: String(plan.id),
    name: String(plan.name || "Plan"),
    code: String(plan.code || "plan"),
    description: plan.description || "",
    monthlyPrice: String(plan.monthlyPrice ?? "0"),
    yearlyPrice: String(plan.yearlyPrice ?? "0"),
    staffLimit: Number(plan.staffLimit || 0),
    clientLimit: Number(plan.clientLimit || 0),
    storageGb: Number(plan.storageGb || 0),
    supportLevel: String(plan.supportLevel || "standard"),
    sortOrder: Number(plan.sortOrder || 0),
    features: Array.isArray(plan.features) ? plan.features : [],
    modules: Array.isArray(plan.modules) ? plan.modules : [],
    source,
  };
}

function isPaidActiveInvoiceStatus(status?: string | null) {
  const normalized = normalizePlanCode(status).replace(/_/g, "");
  return ["paid", "active", "succeeded", "success", "completed", "settled"].includes(normalized);
}

async function resolveTenantPlan(tenant: any) {
  await ensureDefaultSubscriptionPlans().catch(() => null);

  const latestInvoices = await platformDb
    .select({
      invoiceStatus: platformInvoices.status,
      paidAt: platformInvoices.paidAt,
      issuedAt: platformInvoices.issuedAt,
      plan: subscriptionPlans,
    })
    .from(platformInvoices)
    .leftJoin(subscriptionPlans, eq(subscriptionPlans.id, platformInvoices.planId))
    .where(and(eq(platformInvoices.tenantId, tenant.id), isNull(platformInvoices.deletedAt)))
    .orderBy(desc(platformInvoices.paidAt), desc(platformInvoices.issuedAt))
    .limit(10)
    .catch(() => [] as any[]);

  const paidInvoice = latestInvoices.find((row) => isPaidActiveInvoiceStatus(row.invoiceStatus) && row.plan);
  if (paidInvoice?.plan) return buildPlanFromRecord(paidInvoice.plan, "invoice");

  const metadata = tenant?.metadata && typeof tenant.metadata === "object" ? tenant.metadata as Record<string, any> : {};
  const metadataPlanRef = metadata.planId || metadata.planCode || metadata.plan || metadata.subscriptionPlanCode;
  if (metadataPlanRef) {
    const resolved = await resolvePlan(String(metadataPlanRef)).catch(() => null);
    if (resolved) return buildPlanFromRecord(resolved, "tenant");
  }

  if (tenant?.plan) {
    const resolved = await resolvePlan(String(tenant.plan)).catch(() => null);
    if (resolved) return buildPlanFromRecord(resolved, "tenant");
  }

  return buildPlanFromCatalog(defaultCatalogPlan());
}

async function getStaffUsage(tenantId: string) {
  const rolesByUser = new Map<string, string[]>();
  const baseRoleByUser = new Map<string, string>();
  const rows = await db
    .select({ id: users.id, baseRole: users.role, linkedRole: roles.name })
    .from(users)
    .leftJoin(userRoles, eq(userRoles.userId, users.id))
    .leftJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(users.tenantId, tenantId), isNull(users.deletedAt), eq(users.isActive, true)));

  for (const row of rows) {
    baseRoleByUser.set(row.id, normalizeRole(row.baseRole));
    const linked = normalizeRole(row.linkedRole);
    if (linked) rolesByUser.set(row.id, [...(rolesByUser.get(row.id) || []), linked]);
  }

  let count = 0;
  for (const [userId, baseRole] of baseRoleByUser.entries()) {
    const assigned = rolesByUser.get(userId) || [];
    const allRoles = assigned.length ? assigned : [baseRole];
    const isPatientLike = allRoles.some((role) => PATIENT_ROLE_TOKENS.includes(role));
    if (!isPatientLike) count += 1;
  }
  return count;
}

async function getClientUsage(tenantId: string) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(patients)
    .where(and(eq(patients.tenantId, tenantId), isNull(patients.deletedAt)));
  return Number(row?.count || 0);
}

export type TenantPlanUsage = Awaited<ReturnType<typeof getTenantPlanUsage>>;

export async function getTenantPlanUsage(tenantId: string) {
  const tenant = await platformDb.query.tenants.findFirst({ where: eq(tenants.id, tenantId) });
  if (!tenant) throw new Error("Tenant not found");

  const [plan, staff, clients, storageBytes] = await Promise.all([
    resolveTenantPlan(tenant),
    getStaffUsage(tenantId),
    getClientUsage(tenantId),
    getTenantStorageUsageBytes(tenantId),
  ]);

  const storageGb = roundUsage(bytesToGb(storageBytes));
  const limits = {
    staff: Number(plan.staffLimit || 0),
    clients: Number(plan.clientLimit || 0),
    storageGb: Number(plan.storageGb || 0),
  };
  const usage = { staff, clients, storageGb };
  const overLimit = {
    staff: limits.staff > 0 && usage.staff >= limits.staff,
    clients: limits.clients > 0 && usage.clients >= limits.clients,
    storage: limits.storageGb > 0 && usage.storageGb >= limits.storageGb,
  };

  const warnings: string[] = [];
  if (overLimit.staff) warnings.push(`Staff limit reached (${usage.staff}/${limits.staff}). You can still add staff; consider upgrading.`);
  if (overLimit.clients) warnings.push(`Client limit reached (${usage.clients}/${limits.clients}). You can still add clients; consider upgrading.`);
  if (overLimit.storage) warnings.push(`Storage limit reached (${usage.storageGb}GB/${limits.storageGb}GB). You can still upload; consider upgrading.`);

  const plans = await platformDb.select().from(subscriptionPlans).where(and(isNull(subscriptionPlans.deletedAt), eq(subscriptionPlans.isActive, true))).orderBy(subscriptionPlans.sortOrder, subscriptionPlans.monthlyPrice).catch(() => [] as any[]);
  const ordered = (plans.length ? plans : DEFAULT_SUBSCRIPTION_PLANS).slice().sort((a: any, b: any) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0) || Number(a.monthlyPrice || 0) - Number(b.monthlyPrice || 0));
  const currentIndex = ordered.findIndex((p: any) => normalizePlanCode(p.code) === normalizePlanCode(plan.code));
  const nextPlan = currentIndex >= 0 ? ordered[currentIndex + 1] : ordered.find((p: any) => Number(p.staffLimit || 0) > limits.staff || Number(p.clientLimit || 0) > limits.clients || Number(p.storageGb || 0) > limits.storageGb);
  const upgradeRequired = Object.values(overLimit).some(Boolean);

  return {
    plan,
    limits,
    usage,
    overLimit,
    warnings,
    upgrade: {
      required: upgradeRequired,
      plan: nextPlan ? buildPlanFromRecord(nextPlan, "catalog") : null,
      url: `/tenant/${tenant.slug}/billing#plan`,
      contactUrl: "/contact",
    },
  };
}

export function buildPlanLimitMetadata(usage: TenantPlanUsage, resource: "staff" | "clients" | "storage") {
  return {
    resource,
    planCode: usage.plan.code,
    planName: usage.plan.name,
    limits: usage.limits,
    usage: usage.usage,
    overLimit: usage.overLimit,
    upgrade: usage.upgrade,
  };
}

export function getPlanLimitWarning(usage: TenantPlanUsage, resource: "staff" | "clients" | "storage") {
  const over = usage.overLimit[resource === "storage" ? "storage" : resource];
  if (!over) return null;
  if (resource === "staff") return `Staff limit reached for ${usage.plan.name} (${usage.usage.staff}/${usage.limits.staff}). The staff member was still created.`;
  if (resource === "clients") return `Client limit reached for ${usage.plan.name} (${usage.usage.clients}/${usage.limits.clients}). The patient was still created.`;
  return `Storage limit reached for ${usage.plan.name} (${usage.usage.storageGb}GB/${usage.limits.storageGb}GB). The upload was still accepted.`;
}

export type PlanLimitWarningResource = "staff" | "clients" | "storage";

export type PlanLimitWarningResponse = {
  planWarning: string;
  planLimit: ReturnType<typeof buildPlanLimitMetadata>;
  upgradeUrl: string;
  message: string;
  /** Plan limits are advisory: creation always succeeds. */
  creationBlocked: false;
};

/**
 * Advisory-only response metadata for creation routes. It never changes the
 * outcome of the request; it only tells the caller that a limit was reached and
 * where to request more capacity.
 */
export function buildPlanLimitWarningResponse(
  usage: TenantPlanUsage | null | undefined,
  resource: PlanLimitWarningResource,
): Partial<PlanLimitWarningResponse> {
  const warning = usage ? getPlanLimitWarning(usage, resource) : null;
  if (!usage || !warning) return {};

  const planLimit = buildPlanLimitMetadata(usage, resource);
  return {
    planWarning: warning,
    planLimit,
    upgradeUrl: planLimit.upgrade.url,
    message: warning,
    creationBlocked: false,
  };
}

/** Fails soft: a usage-lookup error must never block the entity already created. */
export async function getPlanLimitWarningResponse(tenantId: string, resource: PlanLimitWarningResource) {
  const usage = await getTenantPlanUsage(tenantId).catch(() => null);
  const response = buildPlanLimitWarningResponse(usage, resource);
  if (usage && response.planWarning) {
    const metric =
      resource === "staff"
        ? { used: usage.usage.staff, limit: usage.limits.staff }
        : resource === "clients"
          ? { used: usage.usage.clients, limit: usage.limits.clients }
          : { used: usage.usage.storageGb, limit: usage.limits.storageGb };
    await sendTenantRoleWorkflowEmail({
      tenantId,
      roles: ["hospital_admin"],
      event: "tenant.plan.limit.warning",
      data: {
        resource,
        used: roundUsage(metric.used),
        limit: metric.limit,
        plan: usage.plan.name,
      },
    }).catch(() => ({ recipients: 0, sent: 0, failed: 0 }));
  }
  return response;
}
