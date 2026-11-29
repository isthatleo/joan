import { and, eq, isNotNull, lte } from "drizzle-orm";
import { platformDb } from "@/lib/db";
import { user as authUser } from "@/lib/auth-schema";
import { platformSettings, tenants } from "@/lib/db/schema";
import { sendPostPurgeWorkflowEmail, sendPurgeWorkflowEmail } from "@/lib/email/notify";

export const PURGE_NOTICE_STAGES = ["30d", "14d", "24h"] as const;
export type PurgeNoticeStage = (typeof PURGE_NOTICE_STAGES)[number];

const DAY = 24 * 60 * 60 * 1000;
const DEDUPE_KEY = "purge_notices";

export function purgeNoticeStage(scheduledPurgeAt: Date, now = new Date()): PurgeNoticeStage | null {
  const remaining = scheduledPurgeAt.getTime() - now.getTime();
  if (remaining <= 0 || remaining > 30 * DAY) return null;
  if (remaining <= DAY) return "24h";
  if (remaining <= 14 * DAY) return "14d";
  return "30d";
}

function normalizeEmail(value: unknown) {
  return String(value || "").trim().toLowerCase();
}

async function loadSupportContact() {
  const row = await platformDb.query.platformSettings
    .findFirst({ where: eq(platformSettings.key, "platform") })
    .catch(() => null);
  const value = row?.value;
  if (!value || typeof value !== "object" || Array.isArray(value)) return "support@joanhealth.tech";
  const source = value as Record<string, any>;
  const configured = source.general?.supportEmail || source.supportEmail;
  return normalizeEmail(configured) || "support@joanhealth.tech";
}

async function loadDedupe() {
  const row = await platformDb.query.platformSettings
    .findFirst({ where: eq(platformSettings.key, DEDUPE_KEY) })
    .catch(() => null);
  return row?.value && typeof row.value === "object" && !Array.isArray(row.value)
    ? (row.value as Record<string, string>)
    : {};
}

async function markNoticeSent(key: string) {
  const current = await loadDedupe();
  if (current[key]) return;
  const value = { ...current, [key]: new Date().toISOString() };
  const existing = await platformDb.query.platformSettings
    .findFirst({ where: eq(platformSettings.key, DEDUPE_KEY) })
    .catch(() => null);
  if (existing) {
    await platformDb
      .update(platformSettings)
      .set({ value, updatedAt: new Date() })
      .where(eq(platformSettings.id, existing.id))
      .catch(() => null);
  } else {
    await platformDb
      .insert(platformSettings)
      .values({ key: DEDUPE_KEY, value })
      .catch(() => null);
  }
}

export async function capturePurgeRecipients(input: {
  tenantId: string;
  slug: string;
  name: string;
  contactEmail?: string | null;
  adminUserId?: string | null;
}) {
  const recipients: Array<{ email: string; name?: string }> = [];
  const seen = new Set<string>();
  const add = (email: unknown, name?: string) => {
    const normalized = normalizeEmail(email);
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    recipients.push({ email: normalized, name });
  };

  add(input.contactEmail, input.name);
  if (input.adminUserId) {
    const authRows = await platformDb
      .select({ id: authUser.id, email: authUser.email, name: authUser.name })
      .from(authUser)
      .where(eq(authUser.id, String(input.adminUserId)))
      .limit(1)
      .catch(() => []);
    if (authRows[0]) add(authRows[0].email || "", authRows[0].name);
  }

  return {
    tenant: { id: input.tenantId, slug: input.slug, name: input.name },
    recipients,
  };
}

/** Sends stage notices before the purge worker removes any data. */
export async function sendPurgeReminders(now = new Date()) {
  const candidates = await platformDb
    .select({
      id: tenants.id,
      slug: tenants.slug,
      name: tenants.name,
      contactEmail: tenants.contactEmail,
      adminUserId: tenants.adminUserId,
      scheduledPurgeAt: tenants.scheduledPurgeAt,
    })
    .from(tenants)
    .where(
      and(
        eq(tenants.provisioningStatus, "archived"),
        isNotNull(tenants.scheduledPurgeAt),
        lte(tenants.scheduledPurgeAt, new Date(now.getTime() + 30 * DAY)),
      ),
    )
    .catch(() => []);

  const dedupe = await loadDedupe();
  const supportContact = await loadSupportContact();
  const notices: Array<{ tenantId: string; slug: string; stage: PurgeNoticeStage; sent: number }> = [];

  for (const tenant of candidates) {
    if (!tenant.scheduledPurgeAt) continue;
    const stage = purgeNoticeStage(tenant.scheduledPurgeAt, now);
    if (!stage) continue;
    const dedupeKey = `purge_notice:${stage}:${tenant.id}`;
    if (dedupe[dedupeKey]) continue;

    const purgeDate = tenant.scheduledPurgeAt.toISOString();
    const data = {
      workspace: tenant.name,
      workspaceSlug: tenant.slug,
      stage,
      purgeDate,
      supportContact,
    };
    let sent = 0;
    for (const recipient of [tenant.contactEmail]) {
      if (!recipient) continue;
      const result = await sendPurgeWorkflowEmail({
        tenantId: tenant.id,
        slug: tenant.slug,
        to: {
          email: recipient,
          name: tenant.name,
          allowRegistryContact: true,
          allowInactive: true,
        },
        event: "tenant.purge.scheduled",
        data,
      }).catch(() => ({ ok: false as const, error: "delivery failed" }));
      if (result.ok) sent += 1;
    }

    if (sent > 0) {
      await markNoticeSent(dedupeKey);
      notices.push({ tenantId: tenant.id, slug: tenant.slug, stage, sent });
    }
  }

  return { ranAt: now.toISOString(), candidates: candidates.length, notices };
}

/** Confirmation is advisory and uses recipients captured before deletion. */
export async function sendPurgeConfirmation(input: {
  tenant: { id: string; slug: string; name: string };
  recipients: Array<{ email: string; name?: string }>;
  purgeDate?: string;
}) {
  const results: Array<{ email: string; ok: boolean }> = [];
  const supportContact = await loadSupportContact();
  for (const recipient of input.recipients) {
    const result = await sendPostPurgeWorkflowEmail({
      tenant: input.tenant,
      recipient,
      data: {
        workspace: input.tenant.name,
        workspaceSlug: input.tenant.slug,
        purgeDate: input.purgeDate || new Date().toISOString(),
        supportContact,
      },
    }).catch(() => ({ ok: false as const, error: "delivery failed" }));
    results.push({ email: recipient.email, ok: result.ok });
  }
  return results;
}
