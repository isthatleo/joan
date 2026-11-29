import { createHash } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";

import { loadPlatformIdentityByEmail, normalizeEmail } from "@/lib/api/tenant-access";
import { getTenantDb, platformDb } from "@/lib/db";
import { patients, roles, tenants, userRoles, users } from "@/lib/db/schema";

import {
  buildWorkflowEmail,
  workflowEventAllowsScope,
  workflowEventScope,
  type WorkflowEvent,
} from "./catalog";
import { buildMedicalEmailText, renderMedicalEmail } from "./render";
import { emitAutomationForWorkflow } from "./resend-automation";
import { sendEmail } from "./send-email";
import { buildRichEmail } from "./zyraos/templates";

type WorkflowData = Record<string, any>;

export type PurgeRecipient = {
  email: string;
  userId?: string;
  name?: string;
  allowRegistryContact?: boolean;
  allowInactive?: boolean;
};

type TenantRecipient = {
  email: string;
  userId?: string;
  name?: string;
  /** Only for onboarding addresses taken from the platform tenant registry. */
  allowRegistryContact?: boolean;
  /** Allow a verified patient on this tenant branch (billing/visit notices). */
  allowPatient?: boolean;
  /** Explicit opt-in for deactivation notices; membership is still strict. */
  allowInactive?: boolean;
};

type SendResult =
  | { ok: true; logId: string; provider: string; messageId: string | null }
  | { ok: false; error: string };

export type WorkflowBulkResult = {
  recipients: number;
  sent: number;
  failed: number;
};

type InvoiceEvent = Extract<WorkflowEvent, "platform.invoice.created" | "platform.invoice.paid" | "platform.invoice.overdue">;

function nameFromEmail(email: string) {
  const local = email.split("@")[0] || "there";
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function idempotencyKey(event: string, tenantId: string, email: string, data: WorkflowData) {
  // Plan-limit warnings are advisory and can be triggered repeatedly by normal
  // usage checks; send at most once per tenant/resource/day/recipient.
  const keyData =
    event === "tenant.plan.limit.warning"
      ? {
          resource: data.resource,
          day: new Date().toISOString().slice(0, 10),
        }
      : (data ?? {});
  return createHash("sha256")
    .update(JSON.stringify([event, tenantId, normalizeEmail(email), keyData]))
    .digest("hex")
    .slice(0, 64);
}

async function resolveTenantScope(input: { tenantId?: string; slug?: string }) {
  const tenantId = input.tenantId?.trim();
  const slug = input.slug?.trim().toLowerCase();
  if (!tenantId && !slug) return null;

  // When both are supplied they must identify the same registry row. This
  // prevents a caller from pairing another tenant's slug with a known id.
  const rows = await platformDb
    .select({
      id: tenants.id,
      slug: tenants.slug,
      name: tenants.name,
      contactEmail: tenants.contactEmail,
      isActive: tenants.isActive,
      deletedAt: tenants.deletedAt,
    })
    .from(tenants)
    .where(
      tenantId && slug
        ? and(eq(tenants.id, tenantId), eq(tenants.slug, slug))
        : tenantId
          ? eq(tenants.id, tenantId)
          : eq(tenants.slug, slug || ""),
    )
    .limit(2)
    .catch(() => []);

  if (rows.length !== 1 || rows[0].deletedAt || rows[0].isActive === false) return null;
  return rows[0];
}

/**
 * Pure verification rule. Candidate rows must already have been read from the
 * tenant's own branch with a tenantId bound in the query. Ambiguous, inactive,
 * deleted or duplicate identities fail closed.
 */
export function verifyTenantRecipientCandidates(input: {
  email: string;
  /** The authoritative tenant id from the platform registry. */
  tenantId?: string;
  userCandidates?: Array<{
    id: string;
    email: string | null;
    fullName?: string | null;
    isActive?: boolean | null;
    deletedAt?: Date | null;
    tenantId?: string | null;
  }>;
  patientCandidates?: Array<{ email: string | null; tenantId?: string | null }>;
  userId?: string;
  name?: string;
  allowPatient?: boolean;
  allowInactive?: boolean;
  allowRegistryContact?: boolean;
  registryContactEmail?: string | null;
}) {
  const email = normalizeEmail(input.email);
  if (!email) return null;

  // Exactly one active member of this branch may receive tenant email.
  const matches = (input.userCandidates || []).filter(
    (row) =>
      (!input.tenantId || row.tenantId === input.tenantId) &&
      !row.deletedAt &&
      (input.allowInactive || row.isActive !== false) &&
      normalizeEmail(row.email) === email,
  );
  if (matches.length === 1) {
    const row = matches[0];
    if (input.userId && row.id !== input.userId) return null;
    return {
      email: row.email || email,
      name: input.name?.trim() || row.fullName?.trim() || nameFromEmail(email),
    };
  }

  if (input.allowPatient) {
    const patientMatches = (input.patientCandidates || []).filter(
      (row) =>
        (!input.tenantId || row.tenantId === input.tenantId) &&
        normalizeEmail(row.email) === email,
    );
    if (patientMatches.length === 1) {
      // Never place a patient name in an email body or subject.
      return { email, name: "there" };
    }
  }

  if (
    input.allowRegistryContact &&
    input.registryContactEmail &&
    normalizeEmail(input.registryContactEmail) === email
  ) {
    return { email, name: input.name?.trim() || nameFromEmail(email) };
  }

  return null;
}

async function resolveTenantRecipient(
  tenantId: string,
  recipient: TenantRecipient,
  registryContactEmail?: string | null,
) {
  const branchDb = await getTenantDb({ tenantId }).catch(() => null);
  if (!branchDb) return null;

  const candidates = await branchDb
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      isActive: users.isActive,
      deletedAt: users.deletedAt,
      tenantId: users.tenantId,
    })
    .from(users)
    .where(and(eq(users.tenantId, tenantId), isNull(users.deletedAt), sql`lower(${users.email}) = ${normalizeEmail(recipient.email)}`))
    .limit(2)
    .catch(() => []);

  let patientRows: Array<{ email: string | null; tenantId?: string | null }> = [];
  if (recipient.allowPatient) {
    patientRows = await branchDb
      .select({ email: patients.email, tenantId: patients.tenantId })
      .from(patients)
      .where(
        and(
          eq(patients.tenantId, tenantId),
          isNull(patients.deletedAt),
          sql`lower(${patients.email}) = ${normalizeEmail(recipient.email)}`,
        ),
      )
      .limit(2)
      .catch(() => []);
  }

  return verifyTenantRecipientCandidates({
    email: recipient.email,
    tenantId,
    userCandidates: candidates,
    patientCandidates: patientRows,
    userId: recipient.userId,
    name: recipient.name,
    allowPatient: recipient.allowPatient,
    allowInactive: recipient.allowInactive,
    allowRegistryContact: recipient.allowRegistryContact,
    registryContactEmail,
  });
}

async function deliver(input: {
  event: WorkflowEvent;
  recipientEmail: string;
  recipientName: string;
  tenant?: { id: string; slug: string; name: string } | null;
  data: WorkflowData;
}) {
  const scope = input.tenant ? "tenant" : "platform";
  if (!workflowEventAllowsScope(input.event, scope)) {
    return { ok: false as const, error: `Event ${input.event} cannot be sent to ${scope} recipients` };
  }

  // Rich provisioning/report/billing messages use the Zyraos-compatible
  // renderer. Every other event keeps the catalogue renderer; recipient
  // verification, scope checks and idempotency happen before this branch.
  const rich = buildRichEmail({
    event: input.event,
    recipientName: input.recipientName,
    tenantName: input.tenant?.name,
    slug: input.tenant?.slug,
    data: input.data,
  });
  const built = rich
    ? null
    : buildWorkflowEmail({
        event: input.event,
        recipientName: input.recipientName,
        tenantName: input.tenant?.name,
        slug: input.tenant?.slug,
        data: input.data,
      });
  const subject = rich?.subject || built?.subject || `Joan notification: ${input.event}`;

  const result = await sendEmail(
    {
      to: input.recipientEmail,
      subject: subject.length > 180 ? `${subject.slice(0, 179)}…` : subject,
      templateName: input.event,
      html: rich?.html || renderMedicalEmail(built!.model),
      text: rich?.text || buildMedicalEmailText(built!.model),
      tenantId: input.tenant?.id,
      tenantSlug: input.tenant?.slug,
      tags: [
        { name: "event", value: input.event },
        { name: "scope", value: input.tenant ? "tenant" : "platform" },
        { name: "tenant_id", value: input.tenant?.id || "platform" },
      ],
    },
    {
      idempotencyKey: idempotencyKey(
        input.event,
        input.tenant?.id || "platform",
        input.recipientEmail,
        input.data,
      ),
      workflowData: input.data,
    },
  );

  if (!result.ok) {
    return { ok: false as const, error: "Email delivery failed" };
  }

  // Resend lifecycle automations are advisory. Emit only after the verified
  // transactional send succeeds, and never let a provider failure roll it back.
  void emitAutomationForWorkflow({
    event: input.event,
    email: input.recipientEmail,
    tenant: input.tenant,
    data: input.data,
  }).catch(() => undefined);

  return {
    ok: true as const,
    logId: result.data.logId,
    provider: result.data.provider,
    messageId: result.data.id,
  };
}

async function deliverTenantEmail(input: {
  tenant: { id: string; slug: string; name: string; contactEmail?: string | null };
  to: TenantRecipient;
  event: WorkflowEvent;
  data: WorkflowData;
}) {
  const recipient = await resolveTenantRecipient(input.tenant.id, input.to, input.tenant.contactEmail);
  if (!recipient) return { ok: false as const, error: "Recipient is not an active member of this tenant" };

  return deliver({
    event: input.event,
    recipientEmail: recipient.email,
    recipientName: recipient.name,
    tenant: { id: input.tenant.id, slug: input.tenant.slug, name: input.tenant.name },
    data: input.data,
  });
}

/**
 * Sends a tenant-scoped workflow email. The recipient must resolve to exactly
 * one active app user on that tenant's own branch, or be the registry contact
 * during onboarding. Client-supplied tenant headers are never consulted.
 *
 * Platform-numbered events are rejected here: internal platform notices go to
 * verified super admins, and platform invoices go through the admin-only
 * billing helper below.
 */
export async function sendTenantWorkflowEmail(input: {
  tenantId?: string;
  slug?: string;
  to: TenantRecipient;
  event: WorkflowEvent;
  data?: WorkflowData;
}): Promise<SendResult> {
  if (workflowEventScope(input.event) !== "tenant") {
    return { ok: false, error: "Platform events require an admin-only delivery path" };
  }

  const tenant = await resolveTenantScope({ tenantId: input.tenantId, slug: input.slug });
  if (!tenant) return { ok: false, error: "Tenant scope could not be resolved" };

  return deliverTenantEmail({
    tenant,
    to: input.to,
    event: input.event,
    data: input.data || {},
  });
}

type PurgeEvent = Extract<WorkflowEvent, "tenant.purge.scheduled" | "tenant.purge.completed">;

/**
 * Archived workspaces are intentionally inactive, so purge notices use a
 * dedicated path that still verifies the recipient on the tenant branch but
 * does not require the workspace to be active.
 */
export async function sendPurgeWorkflowEmail(input: {
  tenantId: string;
  slug?: string;
  to: PurgeRecipient;
  event: PurgeEvent;
  data: WorkflowData;
}): Promise<SendResult> {
  const tenantId = String(input.tenantId || "").trim();
  const slug = String(input.slug || "").trim().toLowerCase();
  const rows = await platformDb
    .select({
      id: tenants.id,
      slug: tenants.slug,
      name: tenants.name,
      contactEmail: tenants.contactEmail,
    })
    .from(tenants)
    .where(
      tenantId && slug
        ? and(eq(tenants.id, tenantId), eq(tenants.slug, slug))
        : tenantId
          ? eq(tenants.id, tenantId)
          : eq(tenants.slug, slug),
    )
    .limit(2)
    .catch(() => []);
  if (rows.length !== 1) return { ok: false, error: "Tenant scope could not be resolved" };
  return deliverTenantEmail({ tenant: rows[0], to: input.to, event: input.event, data: input.data });
}

/** Confirmation recipients were verified before the branch was removed. */
export async function sendPostPurgeWorkflowEmail(input: {
  tenant: { id: string; slug: string; name: string };
  recipient: { email: string; name?: string };
  data: WorkflowData;
}): Promise<SendResult> {
  return deliver({
    event: "tenant.purge.completed",
    recipientEmail: input.recipient.email,
    recipientName: input.recipient.name || nameFromEmail(input.recipient.email),
    tenant: input.tenant,
    data: input.data,
  });
}

/**
 * Sends platform-operations email. Platform recipients must be explicit,
 * verified super-admin identities on the main branch.
 */
export async function sendPlatformWorkflowEmail(input: {
  to: { email: string; name?: string };
  event: WorkflowEvent;
  data?: WorkflowData;
}): Promise<SendResult> {
  const email = normalizeEmail(input.to.email);
  if (!email) return { ok: false, error: "Recipient email is required" };

  const identity = await loadPlatformIdentityByEmail(email).catch(() => null);
  if (!identity?.roles.includes("super_admin")) {
    return { ok: false, error: "Platform recipient must be a verified super admin" };
  }

  return deliver({
    event: input.event,
    recipientEmail: email,
    // The verified main-branch identity is authoritative; a caller-supplied
    // display name must never be able to rewrite who received platform mail.
    recipientName: identity.user.fullName?.trim() || nameFromEmail(email),
    tenant: null,
    data: input.data || {},
  });
}

/**
 * Sends to one verified tenant-branch app user. The tenant is always resolved
 * from the platform registry before the branch is read; no request headers are
 * consulted.
 */
export async function sendTenantUserWorkflowEmail(input: {
  tenantId?: string;
  slug?: string;
  userId: string;
  name?: string;
  /** Explicit opt-in for deactivation notices; membership is still strict. */
  allowInactive?: boolean;
  event: WorkflowEvent;
  data?: WorkflowData;
}): Promise<SendResult> {
  const tenant = await resolveTenantScope({ tenantId: input.tenantId, slug: input.slug });
  if (!tenant) return { ok: false, error: "Tenant scope could not be resolved" };

  const branchDb = await getTenantDb({ tenantId: tenant.id }).catch(() => null);
  if (!branchDb) return { ok: false, error: "Tenant branch could not be resolved" };

  const rows = await branchDb
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      isActive: users.isActive,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(and(eq(users.id, input.userId), eq(users.tenantId, tenant.id), isNull(users.deletedAt)))
    .limit(2)
    .catch(() => []);
  const user = rows.length === 1 ? rows[0] : null;
  if (!user?.email || user.deletedAt || (!input.allowInactive && user.isActive === false)) {
    return { ok: false, error: "Recipient is not an eligible member of this tenant" };
  }

  return sendTenantWorkflowEmail({
    tenantId: tenant.id,
    slug: tenant.slug,
    to: {
      email: user.email,
      userId: user.id,
      name: input.name || user.fullName || undefined,
      allowInactive: input.allowInactive,
    },
    event: input.event,
    data: input.data || {},
  });
}

/** Sends a PHI-free notice to one verified patient on the tenant branch. */
export async function sendTenantPatientWorkflowEmail(input: {
  tenantId?: string;
  slug?: string;
  patientId: string;
  event: WorkflowEvent;
  data?: WorkflowData;
}): Promise<SendResult> {
  const tenant = await resolveTenantScope({ tenantId: input.tenantId, slug: input.slug });
  if (!tenant) return { ok: false, error: "Tenant scope could not be resolved" };

  const branchDb = await getTenantDb({ tenantId: tenant.id }).catch(() => null);
  if (!branchDb) return { ok: false, error: "Tenant branch could not be resolved" };

  const rows = await branchDb
    .select({ id: patients.id, email: patients.email, deletedAt: patients.deletedAt })
    .from(patients)
    .where(and(eq(patients.id, input.patientId), eq(patients.tenantId, tenant.id), isNull(patients.deletedAt)))
    .limit(2)
    .catch(() => []);
  const patient = rows.length === 1 ? rows[0] : null;
  if (!patient?.email || patient.deletedAt) {
    return { ok: false, error: "Recipient is not a patient of this tenant" };
  }

  return sendTenantWorkflowEmail({
    tenantId: tenant.id,
    slug: tenant.slug,
    to: { email: patient.email, allowPatient: true },
    event: input.event,
    data: input.data || {},
  });
}

function normalizeRoleName(value: string | null | undefined) {
  const role = String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (role === "admin" || role === "hospitaladmin") return "hospital_admin";
  if (role === "lab" || role === "lab_tech") return "lab_technician";
  if (role === "reception") return "receptionist";
  return role;
}

/** Sends a PHI-free workflow notice to every verified member of the given roles. */
export async function sendTenantRoleWorkflowEmail(input: {
  tenantId?: string;
  slug?: string;
  roles: string[];
  excludeUserId?: string;
  event: WorkflowEvent;
  data?: WorkflowData;
}): Promise<WorkflowBulkResult> {
  const tenant = await resolveTenantScope({ tenantId: input.tenantId, slug: input.slug });
  if (!tenant) return { recipients: 0, sent: 0, failed: 0 };

  const branchDb = await getTenantDb({ tenantId: tenant.id }).catch(() => null);
  if (!branchDb) return { recipients: 0, sent: 0, failed: 0 };

  const targetRoles = new Set(input.roles.map(normalizeRoleName).filter(Boolean));
  if (!targetRoles.size) return { recipients: 0, sent: 0, failed: 0 };

  const rows = await branchDb
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      baseRole: users.role,
      linkedRole: roles.name,
    })
    .from(users)
    .leftJoin(userRoles, eq(userRoles.userId, users.id))
    .leftJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(users.tenantId, tenant.id), isNull(users.deletedAt)))
    .limit(500)
    .catch(() => []);

  const byId = new Map<string, { id: string; email: string | null; fullName: string | null }>();
  for (const row of rows) {
    if (!row.email || row.id === input.excludeUserId) continue;
    const memberRoles = [normalizeRoleName(row.baseRole), normalizeRoleName(row.linkedRole)].filter(Boolean);
    if (!memberRoles.some((role) => targetRoles.has(role))) continue;
    if (!byId.has(row.id)) byId.set(row.id, row);
  }

  const recipients = Array.from(byId.values());
  const results = await Promise.allSettled(
    recipients.map((user) =>
      sendTenantWorkflowEmail({
        tenantId: tenant.id,
        slug: tenant.slug,
        to: { email: user.email!, userId: user.id, name: user.fullName || undefined },
        event: input.event,
        data: input.data || {},
      }),
    ),
  );
  const sent = results.filter(
    (result) => result.status === "fulfilled" && result.value.ok,
  ).length;
  return { recipients: recipients.length, sent, failed: recipients.length - sent };
}

/** Sends a platform notice to all verified super-admin identities on main. */
export async function sendPlatformSuperAdminWorkflowEmail(input: {
  event: WorkflowEvent;
  data?: WorkflowData;
}): Promise<WorkflowBulkResult> {
  const rows = await platformDb
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      isActive: users.isActive,
      deletedAt: users.deletedAt,
      baseRole: users.role,
      linkedRole: roles.name,
    })
    .from(users)
    .leftJoin(userRoles, eq(userRoles.userId, users.id))
    .leftJoin(roles, eq(roles.id, userRoles.roleId))
    .where(isNull(users.deletedAt))
    .limit(200)
    .catch(() => []);

  const byId = new Map<string, { email: string | null; fullName: string | null }>();
  for (const row of rows) {
    if (!row.email || row.isActive === false) continue;
    const memberRoles = [normalizeRoleName(row.baseRole), normalizeRoleName(row.linkedRole)].filter(Boolean);
    if (!memberRoles.includes("super_admin")) continue;
    if (!byId.has(row.id)) byId.set(row.id, row);
  }

  const recipients = Array.from(byId.values());
  const results = await Promise.allSettled(
    recipients.map((user) =>
      sendPlatformWorkflowEmail({
        to: { email: user.email!, name: user.fullName || undefined },
        event: input.event,
        data: input.data || {},
      }),
    ),
  );
  const sent = results.filter(
    (result) => result.status === "fulfilled" && result.value.ok,
  ).length;
  return { recipients: recipients.length, sent, failed: recipients.length - sent };
}

async function loadTenantAdminRecipients(tenantId: string) {
  const branchDb = await getTenantDb({ tenantId }).catch(() => null);
  if (!branchDb) return [];

  const rows = await branchDb
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      isActive: users.isActive,
      baseRole: users.role,
      linkedRole: roles.name,
    })
    .from(users)
    .leftJoin(userRoles, eq(userRoles.userId, users.id))
    .leftJoin(roles, eq(roles.id, userRoles.roleId))
    .where(and(eq(users.tenantId, tenantId), isNull(users.deletedAt)))
    .limit(500)
    .catch(() => []);

  const byId = new Map<string, { id: string; email: string | null; fullName: string | null }>();
  for (const row of rows) {
    if (!row.email || row.isActive === false) continue;
    const memberRoles = [normalizeRoleName(row.baseRole), normalizeRoleName(row.linkedRole)].filter(Boolean);
    if (!memberRoles.includes("hospital_admin")) continue;
    if (!byId.has(row.id)) byId.set(row.id, row);
  }
  return Array.from(byId.values());
}

/**
 * Platform-numbered invoice notices are tenant-facing billing mail, but they
 * are still platform emails: the recipient must resolve to an active hospital
 * administrator on the verified tenant branch. A registry billing address is
 * accepted only when it is also the address of that verified administrator.
 */
export async function sendPlatformInvoiceWorkflowEmail(input: {
  tenantId: string;
  slug?: string;
  billingEmail?: string | null;
  userId?: string | null;
  event: InvoiceEvent;
  data: WorkflowData;
}): Promise<SendResult> {
  const tenant = await resolveTenantScope({ tenantId: input.tenantId, slug: input.slug });
  if (!tenant) return { ok: false, error: "Tenant scope could not be resolved" };

  const admins = await loadTenantAdminRecipients(tenant.id);
  const billingEmail = normalizeEmail(input.billingEmail);
  const selected =
    (input.userId ? admins.find((admin) => admin.id === input.userId) : undefined) ||
    (billingEmail ? admins.find((admin) => normalizeEmail(admin.email) === billingEmail) : undefined);

  if (!selected?.email) {
    return { ok: false, error: "No verified tenant administrator for this invoice" };
  }

  return deliverTenantEmail({
    tenant,
    to: { email: selected.email, userId: selected.id, name: selected.fullName || undefined },
    event: input.event,
    data: input.data,
  });
}
