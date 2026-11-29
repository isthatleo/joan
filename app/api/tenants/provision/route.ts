import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { getTenantDbByUrl, platformDb } from "@/lib/db";
import {
  auditLogs,
  branches,
  departments,
  permissions,
  provisioningRuns,
  rolePermissions,
  roles,
  tenants,
  userRoles,
  userSettings,
  users,
} from "@/lib/db/schema";
import {
  createProvisioningInvoices,
  provisioningEmailData,
  requireSuperAdmin,
  resolveCommercialPlan,
  sendProvisioningInvoiceStatement,
} from "@/lib/platform-billing";
import { resolveProvisioningQuote } from "@/lib/provisioning-pricing";
import { upsertCredentialAuthUser } from "@/lib/tenant-staff";
import { inferCountryFromCity } from "@/lib/address-city-inference";
import { buildTenantUrl } from "@/lib/tenant-routing";
import { deleteNeonTenantBranch, provisionTenantBranch } from "@/lib/tenant-db/provision";
import { clearTenantConnectionCache, ensureTenantBranchRow } from "@/lib/tenant-db/registry";
import {
  signTenantContext,
  TENANT_CONTEXT_COOKIE,
  tenantContextCookieOptions,
} from "@/lib/tenant-db/tenant-context";
import { mergeUserSettings } from "@/lib/user-settings";
import { sendPlatformWorkflowEmail, sendTenantWorkflowEmail } from "@/lib/email/notify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const provisionSchema = z.object({
  name: z.string().trim().min(2).max(120),
  plan: z.string().trim().min(1).max(120),
  contactEmail: z.string().trim().email(),
  contactPhone: z.string().trim().min(3).max(40).optional().or(z.literal("")),
  address: z.string().trim().max(240).optional().or(z.literal("")),
  city: z.string().trim().max(120).optional().or(z.literal("")),
  country: z.string().trim().max(120).optional().or(z.literal("")),
  timezone: z.string().trim().max(60).default("UTC"),
  logoUrl: z.string().trim().url().optional().or(z.literal("")),
  adminEmail: z.string().trim().email(),
  adminFullName: z.string().trim().min(2).max(120),
  adminPhone: z.string().trim().max(40).optional().or(z.literal("")),
  seedDepartments: z.array(z.string().trim().min(1).max(80)).default([]),
  departments: z.array(z.string().trim().min(1).max(80)).default([]),
  modules: z.array(z.string()).default([]),
  /** Optional because Zyraos permits onboarding-only provisioning. */
  billingInterval: z.string().trim().max(24).optional(),
});

const STAGES = [
  "validate",
  "slug",
  "hospital",
  "admin",
  "roles",
  "departments",
  "modules",
  "billing",
  "audit",
  "handoff",
  "invoice",
] as const;
type StageKey = (typeof STAGES)[number];

const DEFAULT_DEPARTMENTS = ["Reception", "General Medicine", "Pharmacy", "Laboratory", "Emergency"];

const DEFAULT_ROLES = [
  "hospital_admin",
  "doctor",
  "nurse",
  "lab_technician",
  "pharmacist",
  "accountant",
  "receptionist",
  "patient",
  "guardian",
] as const;

const PERMISSIONS = [
  ["users.create", "users", "create", "Create tenant users"],
  ["users.read", "users", "read", "View tenant users"],
  ["users.update", "users", "update", "Update tenant users"],
  ["users.delete", "users", "delete", "Deactivate or remove tenant users"],
  ["roles.create", "roles", "create", "Create tenant roles"],
  ["roles.read", "roles", "read", "View tenant roles"],
  ["roles.update", "roles", "update", "Update tenant roles and permissions"],
  ["roles.delete", "roles", "delete", "Delete custom tenant roles"],
  ["patients.read", "patients", "read", "View patient records"],
  ["patients.update", "patients", "update", "Update patient records"],
  ["appointments.read", "appointments", "read", "View appointments"],
  ["appointments.update", "appointments", "update", "Update appointments"],
  ["billing.read", "billing", "read", "View billing and invoices"],
  ["billing.update", "billing", "update", "Manage billing and payments"],
  ["reports.read", "reports", "read", "View reports and analytics"],
  ["staff.read", "staff", "read", "View staff management"],
  ["staff.update", "staff", "update", "Manage staff access"],
  ["lab.read", "lab", "read", "View lab operations"],
  ["lab.update", "lab", "update", "Manage lab operations"],
  ["pharmacy.read", "pharmacy", "read", "View pharmacy operations"],
  ["pharmacy.update", "pharmacy", "update", "Manage pharmacy operations"],
  ["audit.read", "audit", "read", "View audit logs"],
  ["settings.update", "settings", "update", "Manage hospital settings"],
  ["departments.update", "departments", "update", "Manage departments"],
] as const;

const ALL_PERMISSION_KEYS = PERMISSIONS.map(([key]) => key);

const ROLE_PERMISSION_KEYS: Record<string, readonly string[]> = {
  hospital_admin: ALL_PERMISSION_KEYS,
  doctor: ["patients.read", "patients.update", "appointments.read", "appointments.update", "reports.read", "lab.read"],
  nurse: ["patients.read", "patients.update", "appointments.read", "staff.read"],
  lab_technician: ["patients.read", "lab.read", "lab.update", "reports.read"],
  pharmacist: ["patients.read", "pharmacy.read", "pharmacy.update", "reports.read"],
  accountant: ["patients.read", "billing.read", "billing.update", "reports.read"],
  receptionist: ["users.read", "patients.read", "appointments.read", "appointments.update"],
  patient: ["appointments.read", "billing.read"],
  guardian: ["appointments.read", "patients.read"],
};

function slugify(input: string) {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

async function uniqueSlug(base: string): Promise<string> {
  const candidate = base || `hospital-${Date.now().toString(36)}`;
  const existing = await platformDb
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.slug, candidate))
    .limit(1);
  if (existing.length === 0) return candidate;
  return `${candidate}-${crypto.randomBytes(2).toString("hex")}`;
}

function generateTempPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const nums = "23456789";
  const syms = "!@#$%^&*";
  const all = upper + lower + nums + syms;
  const pick = (set: string) => set[crypto.randomInt(0, set.length)];
  const required = [pick(upper), pick(lower), pick(nums), pick(syms)];
  const rest = Array.from({ length: 8 }, () => pick(all));
  const arr = [...required, ...rest];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.join("");
}

function publicError(error: unknown, stage: StageKey) {
  if (error instanceof z.ZodError) {
    return {
      message: error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; "),
      details: error.issues as unknown,
    };
  }
  const message = error instanceof Error ? error.message : "";
  const safe =
    /^(Selected subscription plan|Tenant branch|Neon |Admin email|Tenant database branch|DATABASE_URL|BETTER_AUTH_SECRET|TENANT_DB_ENCRYPTION_KEY)/.test(
      message,
    );
  return { message: safe ? message : `Provisioning failed at ${stage}`, details: undefined };
}

/** Email is advisory: a mail failure must never fail a provisioning run. */
async function notifyPlatform(
  email: string | null | undefined,
  event: Parameters<typeof sendPlatformWorkflowEmail>[0]["event"],
  tenantName: string,
  data: Record<string, string | number | undefined>,
) {
  if (!email) return;
  await sendPlatformWorkflowEmail({ to: { email }, event, data: { ...data, workspace: tenantName } }).catch(
    () => null,
  );
}

type HandoffResult = {
  channel: "email" | "webhook";
  kind: string;
  ok: boolean;
  provider?: string | null;
  messageId?: string | null;
  error?: string;
};

function recordHandoffResult(
  results: HandoffResult[],
  channel: HandoffResult["channel"],
  kind: string,
  result: unknown,
) {
  const value = result && typeof result === "object" ? (result as Record<string, any>) : {};
  const ok = value.ok === true;
  results.push({
    channel,
    kind,
    ok,
    ...(typeof value.provider === "string" && value.provider ? { provider: value.provider } : {}),
    ...(typeof value.messageId === "string" && value.messageId ? { messageId: value.messageId } : {}),
    ...(!ok && typeof value.error === "string" && value.error
      ? { error: value.error.slice(0, 200) }
      : {}),
  });
}

/** Optional platform webhook; never includes credentials or patient data. */
async function deliverProvisioningWebhook(input: {
  tenant: { id: string; name: string; slug: string; tenantUrl: string };
  adminUser: { name: string; email: string };
  planName: string;
  invoices: { setup: string; subscription: string | null };
  database: Record<string, unknown>;
}) {
  const url = String(process.env.PROVISIONING_WEBHOOK_URL || "").trim();
  if (!url) return null;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        event: "tenant.provisioned",
        ...input,
      }),
    });
    return { ok: response.ok, error: response.ok ? undefined : `Webhook failed (${response.status})` };
  } catch {
    return { ok: false, error: "Webhook failed" };
  }
}

export async function POST(request: NextRequest) {
  // Provisioning creates a live hospital-admin credential and returns its
  // temporary password in the response stream — only a platform super admin
  // may trigger this.
  const access = await requireSuperAdmin(request);
  if (!access.ok) return access.response;

  // Validate all required provider configuration before any registry or branch
  // write. A missing config must never fall back to storing tenant data on main.
  if (!process.env.NEON_API_KEY || !process.env.NEON_PROJECT_ID) {
    return NextResponse.json(
      { error: "Tenant branch isolation requires NEON_API_KEY and NEON_PROJECT_ID on the server." },
      { status: 503 },
    );
  }
  if (!process.env.BETTER_AUTH_SECRET) {
    return NextResponse.json(
      { error: "Tenant context signing requires BETTER_AUTH_SECRET on the server." },
      { status: 503 },
    );
  }

  const body = await request.json().catch(() => ({}));
  const encoder = new TextEncoder();
  const chunks: string[] = [];
  const send = (event: string, data: any) => {
    chunks.push(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const stage = (key: StageKey, status: "start" | "done" | "error", extra: any = {}) =>
    send("stage", { key, status, ...extra });

  const tenantId = crypto.randomUUID();
  const runId = crypto.randomUUID();
  let slug = "";
  let branchUrl = "";
  let adminUserId = "";
  let currentStage: StageKey = "validate";
  let succeeded = false;
  let signedContext: string | null = null;
  let createdBranch: { projectId?: string; branchId?: string } | null = null;

  try {
    currentStage = "validate";
    stage("validate", "start");
    const parsedData = provisionSchema.parse(body);
    const data = {
      ...parsedData,
      adminEmail: parsedData.adminEmail.trim().toLowerCase(),
      contactEmail: parsedData.contactEmail.trim().toLowerCase(),
      country: parsedData.country || inferCountryFromCity(parsedData.city) || "",
    };
    const selectedPlan = await resolveCommercialPlan(data.plan);
    if (!selectedPlan?.id || selectedPlan.isActive === false) {
      throw new Error("Selected subscription plan is unavailable.");
    }
    const quote = resolveProvisioningQuote(selectedPlan, data.billingInterval);
    stage("validate", "done", {
      plan: selectedPlan.name,
      billingInterval: quote.access?.interval || "onboarding-only",
      setupAmount: quote.setup.amount,
      accessAmount: quote.access?.amount || null,
    });
    await notifyPlatform(
      access.user?.email,
      "platform.provisioning.started",
      data.name,
      {
        requestedBy: access.user?.fullName || access.user?.email || undefined,
        plan: selectedPlan.name,
        billingInterval: quote.access?.interval || "onboarding-only",
      },
    );

    currentStage = "slug";
    stage("slug", "start");
    slug = await uniqueSlug(slugify(data.name));
    const tenantUrl = buildTenantUrl(slug);
    stage("slug", "done", { slug, baseSlug: slugify(data.name), tenantUrl });

    currentStage = "hospital";
    stage("hospital", "start");
    const branch = await provisionTenantBranch({ tenantId, slug, name: data.name });
    branchUrl = branch.databaseUrl;
    createdBranch = {
      projectId: branch.metadata.neonProjectId,
      branchId: branch.branchId,
    };
    await platformDb.insert(tenants).values({
      id: tenantId,
      name: data.name,
      slug,
      plan: selectedPlan.name,
      isActive: true,
      contactEmail: data.contactEmail,
      contactPhone: data.contactPhone || null,
      address: data.address || null,
      city: data.city || null,
      country: data.country || null,
      timezone: data.timezone || "UTC",
      logoUrl: data.logoUrl || null,
      provisioningStatus: "in_progress",
      metadata: {
        neonBranch: branch.metadata,
        modules: data.modules,
        planId: selectedPlan.id,
        planCode: selectedPlan.code,
      },
    });
    // The run references the tenant row, so it is created only after the
    // registry entry exists.
    await platformDb.insert(provisioningRuns).values({
      id: runId,
      tenantId,
      status: "running",
      stage: "hospital",
      metadata: { input: data },
    });
    // Zyraos invalidates master caches only after the durable registry write.
    clearTenantConnectionCache(tenantId, slug);
    stage("hospital", "done", {
      tenantId,
      slug,
      tenantUrl,
      isolationMode: "neon-branch",
      mode: branch.mode,
      provider: branch.provider,
      branchName: branch.branchName,
      databaseName: branch.databaseName,
    });

    const branchDb = await getTenantDbByUrl(branchUrl);
    await ensureTenantBranchRow(branchDb, {
      id: tenantId,
      name: data.name,
      slug,
      plan: selectedPlan.name,
      contactEmail: data.contactEmail,
    });

    currentStage = "admin";
    stage("admin", "start");
    await platformDb.update(provisioningRuns).set({ stage: "admin" }).where(eq(provisioningRuns.id, runId));
    const existingAdmin = await branchDb.query.users.findFirst({
      where: eq(users.email, data.adminEmail),
      columns: { id: true },
    }).catch(() => null);
    if (existingAdmin) throw new Error("Admin email is already in use in this tenant branch.");

    const tempPassword = generateTempPassword();
    const passwordHash = await bcrypt.hash(tempPassword, 12);
    adminUserId = crypto.randomUUID();
    await branchDb.insert(users).values({
      id: adminUserId,
      tenantId,
      email: data.adminEmail,
      passwordHash,
      fullName: data.adminFullName,
      phone: data.adminPhone || null,
      role: "hospital_admin",
      isActive: true,
    });

    // Better Auth identity rows stay on the main branch; the app user above
    // stays in the tenant branch and is linked only by verified session email.
    await upsertCredentialAuthUser({
      appUserId: adminUserId,
      email: data.adminEmail,
      fullName: data.adminFullName,
      passwordHash,
      emailVerified: true,
    });

    await branchDb.insert(userSettings).values({
      userId: adminUserId,
      settings: mergeUserSettings({
        security: {
          forcePasswordChange: true,
          passwordLastChanged: "",
          failedLoginAttempts: 0,
          lockoutUntil: "",
        },
      }),
      updatedAt: new Date(),
    });
    await platformDb
      .update(tenants)
      .set({ adminUserId, updatedAt: new Date() })
      .where(eq(tenants.id, tenantId));
    stage("admin", "done", { adminEmail: data.adminEmail, adminName: data.adminFullName });

    currentStage = "roles";
    stage("roles", "start");
    await platformDb.update(provisioningRuns).set({ stage: "roles" }).where(eq(provisioningRuns.id, runId));
    const permissionRows = await branchDb
      .insert(permissions)
      .values(PERMISSIONS.map(([key, resource, action, description]) => ({ key, resource, action, description })))
      .returning();
    const permissionIdByKey = new Map(permissionRows.map((permission) => [permission.key, permission.id]));
    const insertedRoles = await branchDb
      .insert(roles)
      .values(DEFAULT_ROLES.map((name) => ({ tenantId, name })))
      .returning();
    const assignments = insertedRoles.flatMap((role) =>
      (ROLE_PERMISSION_KEYS[role.name] || []).flatMap((key) => {
        const permissionId = permissionIdByKey.get(key);
        return permissionId ? [{ roleId: role.id, permissionId, scope: "tenant" }] : [];
      }),
    );
    if (assignments.length) await branchDb.insert(rolePermissions).values(assignments);
    const adminRole = insertedRoles.find((role) => role.name === "hospital_admin");
    if (adminRole) await branchDb.insert(userRoles).values({ userId: adminUserId, roleId: adminRole.id });
    stage("roles", "done", { count: insertedRoles.length, permissions: permissionRows.length });

    currentStage = "departments";
    stage("departments", "start");
    await platformDb.update(provisioningRuns).set({ stage: "departments" }).where(eq(provisioningRuns.id, runId));
    const deptNames =
      data.seedDepartments.length > 0
        ? data.seedDepartments
        : data.departments.length > 0
          ? data.departments
          : DEFAULT_DEPARTMENTS;
    await branchDb.insert(departments).values(deptNames.map((name) => ({ tenantId, name })));
    await branchDb.insert(branches).values({
      tenantId,
      name: "Main Campus",
      address: data.address || null,
    });
    stage("departments", "done", { count: deptNames.length, departments: deptNames });

    currentStage = "modules";
    stage("modules", "start");
    await platformDb.update(provisioningRuns).set({ stage: "modules" }).where(eq(provisioningRuns.id, runId));
    await platformDb
      .update(tenants)
      .set({
        adminUserId,
        provisioningStatus: "active",
        provisionedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(tenants.id, tenantId));
    stage("modules", "done", { count: data.modules.length, modules: data.modules });

    currentStage = "billing";
    stage("billing", "start");
    await platformDb.update(provisioningRuns).set({ stage: "billing" }).where(eq(provisioningRuns.id, runId));
    const { setupInvoice, subscriptionInvoice } = await createProvisioningInvoices({
      tenantId,
      tenantName: data.name,
      tenantSlug: slug,
      plan: selectedPlan,
      quote,
      adminUserId,
    });
    const emailData = provisioningEmailData({
      tenantName: data.name,
      tenantSlug: slug,
      plan: selectedPlan,
      quote,
      setupInvoice,
      subscriptionInvoice,
      adminUserId,
      adminName: data.adminFullName,
      adminEmail: data.adminEmail,
      portalUrl: buildTenantUrl(slug),
      enabledModules: data.modules,
      departments: deptNames,
      runId,
      requestedBy: access.user?.fullName || access.user?.email || undefined,
      address: data.address,
      city: data.city,
      country: data.country,
      phone: data.contactPhone,
      website: "",
      logoUrl: data.logoUrl,
      createdBy: access.user?.id || null,
    });
    stage("billing", "done", {
      setupInvoiceNumber: setupInvoice.invoiceNumber,
      setupAmount: setupInvoice.total,
      subscriptionInvoiceNumber: subscriptionInvoice?.invoiceNumber || null,
      subscriptionAmount: subscriptionInvoice?.total || null,
      billingInterval: quote.access?.interval || "onboarding-only",
      status: setupInvoice.status,
    });

    const database = {
      mode: branch.mode,
      provider: branch.provider,
      isolated: branch.isolated,
      branchId: branch.branchId,
      endpointId: branch.endpointId || null,
      branchName: branch.branchName,
      databaseName: branch.databaseName,
      adminDatabaseName: branch.adminDatabaseName,
      roleName: branch.roleName,
      message: branch.message,
    };

    currentStage = "audit";
    stage("audit", "start");
    await platformDb.update(provisioningRuns).set({ stage: "audit" }).where(eq(provisioningRuns.id, runId));
    await platformDb.insert(auditLogs).values({
      tenantId,
      userId: access.user?.id || null,
      action: "tenant.provisioned",
      entity: "tenant",
      entityId: tenantId,
      metadata: {
        name: data.name,
        slug,
        plan: selectedPlan.name,
        planCode: selectedPlan.code,
        billingInterval: quote.access?.interval || "onboarding-only",
        setupInvoiceId: setupInvoice.id,
        setupInvoiceNumber: setupInvoice.invoiceNumber,
        subscriptionInvoiceId: subscriptionInvoice?.id || null,
        subscriptionInvoiceNumber: subscriptionInvoice?.invoiceNumber || null,
        invoiceId: setupInvoice.id,
        invoiceNumber: setupInvoice.invoiceNumber,
        invoiceStatus: setupInvoice.status,
        modules: data.modules,
        departments: deptNames,
        isolationMode: "neon-branch",
        database,
        billing: {
          currency: quote.setup.currency,
          setupInvoice: setupInvoice.invoiceNumber,
          subscriptionInvoice: subscriptionInvoice?.invoiceNumber || null,
        },
      },
    });
    stage("audit", "done");

    // Zyraos delivery sequence. Every channel is advisory: once the tenant and
    // branch exist, a provider failure never rolls back the workspace.
    const delivery: HandoffResult[] = [];
    currentStage = "handoff";
    stage("handoff", "start");
    await platformDb.update(provisioningRuns).set({ stage: "handoff" }).where(eq(provisioningRuns.id, runId));

    recordHandoffResult(
      delivery,
      "email",
      "provisioning_report",
      await sendTenantWorkflowEmail({
        tenantId,
        slug,
        to: { email: data.adminEmail, name: data.adminFullName },
        event: "tenant.provisioning.report",
        data: emailData,
      }).catch((error) => ({ ok: false, error: String(error?.message || error) })),
    );
    recordHandoffResult(
      delivery,
      "email",
      "credentials",
      await sendTenantWorkflowEmail({
        tenantId,
        slug,
        to: { email: data.adminEmail, name: data.adminFullName },
        event: "tenant.welcome",
        data: { role: "hospital_admin", supportEmail: "support@joanhealth.tech" },
      }).catch((error) => ({ ok: false, error: String(error?.message || error) })),
    );

    if (process.env.PROVISIONING_EMAIL_SUPPORT_COPY === "true") {
      recordHandoffResult(
        delivery,
        "email",
        "support_copy",
        await sendPlatformWorkflowEmail({
          to: {
            email: process.env.PROVISIONING_SUPPORT_EMAIL || "support@joanhealth.tech",
            name: "Joan Support",
          },
          event: "platform.provisioning.ready",
          data: emailData,
        }).catch((error) => ({ ok: false, error: String(error?.message || error) })),
      );
    }

    recordHandoffResult(
      delivery,
      "webhook",
      "tenant.provisioned",
      await deliverProvisioningWebhook({
        tenant: { id: tenantId, name: data.name, slug, tenantUrl: buildTenantUrl(slug) },
        adminUser: { name: data.adminFullName, email: data.adminEmail },
        planName: selectedPlan.name,
        invoices: {
          setup: setupInvoice.invoiceNumber,
          subscription: subscriptionInvoice?.invoiceNumber || null,
        },
        database,
      }).catch((error) => ({ ok: false, error: String(error?.message || error) })),
    );

    const handoffOk = delivery.some((result) => result.channel === "email" && result.ok);
    await platformDb.insert(auditLogs).values({
      tenantId,
      userId: access.user?.id || null,
      action: "tenant.provisioning.handoff.delivered",
      entity: "tenant",
      entityId: tenantId,
      metadata: { delivery, ok: handoffOk },
    });
    stage("handoff", "done", { ok: handoffOk, channels: delivery.length });

    currentStage = "invoice";
    stage("invoice", "start");
    await platformDb.update(provisioningRuns).set({ stage: "invoice" }).where(eq(provisioningRuns.id, runId));
    const invoiceMessage = await sendProvisioningInvoiceStatement({
      tenantId,
      tenantSlug: slug,
      billingEmail: data.contactEmail || data.adminEmail,
      adminUserId,
      data: emailData,
    }).catch((error) => ({ ok: false, error: String(error?.message || error) }));
    await platformDb.insert(auditLogs).values({
      tenantId,
      userId: access.user?.id || null,
      action: "tenant.provisioning.invoices.sent",
      entity: "tenant",
      entityId: tenantId,
      metadata: {
        recipient: data.contactEmail || data.adminEmail,
        currency: quote.setup.currency,
        onboardingInvoice: setupInvoice.invoiceNumber,
        subscriptionInvoice: subscriptionInvoice?.invoiceNumber || null,
        provider: (invoiceMessage as any)?.provider || null,
        providerMessageId: (invoiceMessage as any)?.messageId || null,
        status: (invoiceMessage as any)?.ok ? "success" : "warning",
      },
    });
    stage("invoice", "done", {
      setupInvoiceNumber: setupInvoice.invoiceNumber,
      subscriptionInvoiceNumber: subscriptionInvoice?.invoiceNumber || null,
      delivered: (invoiceMessage as any)?.ok === true,
    });

    await platformDb.update(provisioningRuns).set({
      status: "completed",
      stage: "invoice",
      completedAt: new Date(),
      metadata: {
        input: data,
        result: {
          tenantId,
          slug,
          tenantUrl: buildTenantUrl(slug),
          adminId: adminUserId,
          setupInvoiceId: setupInvoice.id,
          setupInvoiceNumber: setupInvoice.invoiceNumber,
          subscriptionInvoiceId: subscriptionInvoice?.id || null,
          subscriptionInvoiceNumber: subscriptionInvoice?.invoiceNumber || null,
          billingInterval: quote.access?.interval || "onboarding-only",
          departments: deptNames,
          modules: data.modules,
          database,
          delivery,
          handoffOk,
        },
      },
    }).where(eq(provisioningRuns.id, runId));

    signedContext = await signTenantContext({
      tenantId,
      slug,
      userId: adminUserId,
    }).catch(() => null);
    succeeded = true;
    send("done", {
      ok: true,
      tenant: { id: tenantId, name: data.name, slug, tenantUrl: buildTenantUrl(slug), adminUserId },
      admin: {
        id: adminUserId,
        email: data.adminEmail,
        fullName: data.adminFullName,
        tempPassword,
      },
      invoices: {
        currency: quote.setup.currency,
        setup: {
          id: setupInvoice.id,
          number: setupInvoice.invoiceNumber,
          amount: setupInvoice.total,
        },
        subscription: subscriptionInvoice
          ? {
              id: subscriptionInvoice.id,
              number: subscriptionInvoice.invoiceNumber,
              amount: subscriptionInvoice.total,
              billingInterval: quote.access?.interval || null,
            }
          : null,
      },
      database: {
        mode: branch.mode,
        provider: branch.provider,
        branchId: branch.branchId,
        databaseName: branch.databaseName,
      },
      delivery,
      departments: deptNames,
    });
  } catch (error) {
    const safe = publicError(error, currentStage);
    stage(currentStage, "error", { error: safe.message, details: safe.details });

    if (createdBranch?.branchId) {
      const cleanup = await deleteNeonTenantBranch({
        projectId: createdBranch.projectId || process.env.NEON_PROJECT_ID || "",
        branchId: createdBranch.branchId,
      }).catch((cleanupError) => ({
        attempted: true,
        deleted: false,
        message: `Neon cleanup failed: ${String(cleanupError?.message || cleanupError).slice(0, 120)}`,
      }));
      send("cleanup", { branchId: createdBranch.branchId, ...cleanup });
      await platformDb
        .insert(auditLogs)
        .values({
          tenantId,
          action: "tenant.provisioning.cleanup",
          entity: "tenant_branch",
          entityId: tenantId,
          metadata: { runId, stage: currentStage, cleanup },
        })
        .catch(() => null);
    }

    await platformDb
      .update(provisioningRuns)
      .set({
        status: "failed",
        stage: currentStage,
        errorMessage: safe.message,
        completedAt: new Date(),
      })
      .where(eq(provisioningRuns.id, runId))
      .catch(() => null);
    await platformDb
      .update(tenants)
      .set({ provisioningStatus: "failed", updatedAt: new Date() })
      .where(eq(tenants.id, tenantId))
      .catch(() => null);
    await notifyPlatform(access.user?.email, "platform.provisioning.failed", body?.name || "a workspace", {
      stage: currentStage,
      runId,
      detail: safe.message,
    });
    send("error", {
      ok: false,
      stage: currentStage,
      error: safe.message,
      details: safe.details,
    });
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });

  const response = new NextResponse(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
  if (succeeded && signedContext) {
    response.cookies.set({
      name: TENANT_CONTEXT_COOKIE,
      value: signedContext,
      ...tenantContextCookieOptions(),
    });
  }
  return response;
}
