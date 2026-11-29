import { Resend } from "resend";
import { z } from "zod";
import { createHash, createHmac } from "crypto";
import { getTenantDb, platformDb } from "@/lib/db";
import { emailSendLog, integrations, tenantSettings, tenants } from "@/lib/db/schema";
import { decryptSecret } from "@/lib/crypto";
import { getProvider } from "@/lib/integrations/providers";
import { addressOnly, BILLING_FROM_EMAIL, brandedFrom, isBillingEvent } from "./sender";
import { and, eq, isNull, sql } from "drizzle-orm";

const AttachmentSchema = z.object({
  filename: z.string().min(1),
  content: z.string().min(1),
  contentType: z.string().optional(),
});

export const sendEmailSchema = z
  .object({
    to: z.union([z.string().email(), z.array(z.string().email()).min(1)]),
    cc: z.array(z.string().email()).optional(),
    bcc: z.array(z.string().email()).optional(),
    replyTo: z.string().email().optional(),
    from: z.string().optional(),
    provider: z.string().trim().min(1).optional(),
    subject: z.string().trim().min(1).max(250),
    templateName: z.string().trim().min(1).optional(),
    template: z
      .object({
        templateName: z.string().trim().min(1).optional(),
        firstName: z.string().optional(),
        recipientName: z.string().optional(),
        preheader: z.string().optional(),
        heading: z.string().optional(),
        body: z.string().optional(),
        bodyHtml: z.string().optional(),
        ctaLabel: z.string().optional(),
        ctaUrl: z.string().url().optional(),
        secondaryCtaLabel: z.string().optional(),
        secondaryCtaUrl: z.string().url().optional(),
        brandName: z.string().optional(),
        brandColor: z.string().optional(),
        brandLogoUrl: z.string().url().optional(),
        footerNote: z.string().optional(),
        supportEmail: z.string().email().optional(),
        previewLabel: z.string().optional(),
        statusLabel: z.string().optional(),
        statusTone: z.enum(["default", "success", "warning", "danger", "info"]).optional(),
        summary: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
        sections: z.array(
          z.object({
            title: z.string(),
            body: z.string().optional(),
            bodyHtml: z.string().optional(),
          })
        ).optional(),
        footerLinks: z.array(z.object({ label: z.string(), href: z.string().url() })).optional(),
        variant: z.enum(["default", "alert", "success", "invoice", "report"]).optional(),
        items: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
      })
      .optional(),
    html: z.string().optional(),
    text: z.string().optional(),
    attachments: z.array(AttachmentSchema).optional(),
    tags: z.array(z.object({ name: z.string(), value: z.string() })).optional(),
    scheduledAt: z.string().datetime().optional(),
    tenantSlug: z.string().trim().min(1).optional(),
    tenantId: z.string().uuid().optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.template && !value.html && !value.text) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["template"],
        message: "Provide one of template, html, or text",
      });
    }
  });

import { buildMedicalEmailText, getEmailAssetBaseUrl, renderMedicalEmail } from "./render";
import type { EmailIconName, EmailTone, MedicalEmailModel } from "./model";

const FALLBACK_PROVIDER_ORDER = ["resend", "brevo", "sendgrid", "mailgun", "mailgram", "aws-ses"] as const;

type ProviderId = (typeof FALLBACK_PROVIDER_ORDER)[number] | "gmail";

export type SendEmailPayload = z.infer<typeof sendEmailSchema>;

type ResolvedProvider = {
  provider: ProviderId;
  tenantId: string | null;
  credentials: Record<string, string>;
  fromAddress: string;
};

type EmailTemplatePayload = NonNullable<SendEmailPayload["template"]>;

function toRecipientList(value: string | string[]) {
  return Array.isArray(value) ? value : [value];
}

/**
 * Email providers restrict tag names/values to a narrow ASCII alphabet. Our
 * workflow event names contain dots, so normalize them once before dispatch
 * instead of leaking provider-specific characters into every transport.
 */
export function sanitizeTags(tags: SendEmailPayload["tags"]) {
  if (!tags) return undefined;
  const normalize = (value: string) =>
    value
      .trim()
      .replace(/[^A-Za-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 80);
  return tags
    .map((tag) => ({ name: normalize(tag.name), value: normalize(tag.value) }))
    .filter((tag) => tag.name && tag.value);
}

function stripHtml(value: string) {
  return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function templateToModel(template: EmailTemplatePayload): MedicalEmailModel {
  const toneByStatus: Record<string, EmailTone> = {
    default: "info",
    success: "success",
    warning: "warning",
    danger: "critical",
    info: "info",
  };
  const iconByVariant: Record<string, EmailIconName> = {
    default: "message",
    alert: "alert",
    success: "provisioning",
    invoice: "invoice",
    report: "report",
  };
  const recipientName = template.recipientName || template.firstName || "there";
  const intro =
    template.body?.trim() ||
    stripHtml(template.bodyHtml || "") ||
    "We have an update for you. Review the details below and take action if needed.";

  return {
    event: template.templateName || "generic",
    eyebrow: template.previewLabel || template.brandName || "Service update",
    heading: template.heading || `Hello ${recipientName},`,
    intro,
    recipientName,
    tenantName: template.brandName === "Joan Healthcare" ? undefined : template.brandName,
    appUrl: getEmailAssetBaseUrl(),
    supportEmail: template.supportEmail || "support@joan.health",
    tone: template.statusTone ? toneByStatus[template.statusTone] || "info" : "info",
    icon: template.variant ? iconByVariant[template.variant] || "message" : "message",
    badge: template.statusLabel,
    facts: [
      ...(template.summary || []).map((item) => ({ label: item.label, value: item.value })),
      ...(template.items || []).map((item) => ({ label: item.label, value: item.value })),
    ].slice(0, 4),
    sections: (template.sections || []).map((section) => ({
      title: section.title,
      body: section.body?.trim() || stripHtml(section.bodyHtml || ""),
    })),
    primaryCta: template.ctaUrl && template.ctaLabel ? { label: template.ctaLabel, url: template.ctaUrl } : undefined,
    secondaryCta:
      template.secondaryCtaUrl && template.secondaryCtaLabel
        ? { label: template.secondaryCtaLabel, url: template.secondaryCtaUrl }
        : undefined,
    note: template.footerNote,
  };
}

function renderTemplateHtml(template: EmailTemplatePayload) {
  return renderMedicalEmail(templateToModel(template));
}

function buildTextBody(payload: SendEmailPayload) {
  if (payload.text?.trim()) return payload.text.trim();
  if (payload.template) return buildMedicalEmailText(templateToModel(payload.template));
  if (payload.html?.trim()) return stripHtml(payload.html);
  return payload.subject;
}

function buildHtmlBody(payload: SendEmailPayload) {
  if (payload.template) {
    return renderTemplateHtml(payload.template);
  }
  if (payload.html?.trim()) return payload.html;
  if (payload.text?.trim()) {
    return `<html><body><pre style=\"font-family:Arial,sans-serif;white-space:pre-wrap\">${payload.text}</pre></body></html>`;
  }
  return `<html><body><p>${payload.subject}</p></body></html>`;
}

function pickFromAddress(payload: SendEmailPayload, credentials: Record<string, string>) {
  // Billing identity is enforced here rather than trusted from a caller's
  // `from` value: every invoice notice must come from the verified inbox.
  if (isBillingEvent(payload)) return brandedFrom(BILLING_FROM_EMAIL);

  const raw =
    payload.from?.trim() ||
    credentials.fromEmail ||
    process.env.EMAIL_FROM?.trim() ||
    // The Resend test sender is only suitable for local development. Production
    // must configure EMAIL_FROM (or a verified tenant integration sender).
    (process.env.NODE_ENV === "production" ? "" : "onboarding@resend.dev");
  if (!raw) return null;
  return brandedFrom(addressOnly(raw));
}

async function loadTenantCredentials(scopedDb: any, tenantId: string, provider: ProviderId) {
  const [row] = await scopedDb
    .select()
    .from(integrations)
    .where(
      and(
        eq(integrations.tenantId, tenantId),
        eq(integrations.provider, provider),
        eq(integrations.isActive, true),
        isNull(integrations.deletedAt),
      ),
    )
    .limit(1)
    .catch(() => []);

  if (!row) return {};
  const spec = getProvider(provider);
  const config = (row.config || {}) as Record<string, any>;
  const credentials: Record<string, string> = {};
  for (const field of spec?.fields || []) {
    const value = config[field.key];
    if (value == null) continue;
    credentials[field.key] = field.type === "password" ? decryptSecret(String(value)) : String(value);
  }
  if (row.accountName) credentials.fromName = String(row.accountName);
  return credentials;
}

async function resolveProvider(payload: SendEmailPayload): Promise<ResolvedProvider | null> {
  let tenantId: string | null = payload.tenantId || null;

  if (!tenantId && payload.tenantSlug) {
    const [row] = await platformDb
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, payload.tenantSlug.trim().toLowerCase()))
      .limit(1)
      .catch(() => []);
    tenantId = row?.id || null;
  }

  // Integration credentials and communication preferences are tenant-owned and
  // must be read from that tenant's branch, never from whichever branch a
  // request happened to be routed to.
  const scopedDb = tenantId ? await getTenantDb({ tenantId }).catch(() => null) : null;
  const communicationSettings: Record<string, any> = {};
  if (scopedDb) {
    const [preference] = await scopedDb
      .select({ value: tenantSettings.value })
      .from(tenantSettings)
      .where(and(eq(tenantSettings.tenantId, tenantId as string), eq(tenantSettings.key, "communication")))
      .limit(1)
      .catch(() => []);
    if (preference?.value && typeof preference.value === "object") {
      Object.assign(communicationSettings, preference.value);
    }
  }

  const preferredProvider = (payload.provider || communicationSettings.emailProvider || "resend") as ProviderId;
  // Billing mail must come from the verified billing address. Other providers
  // cannot be trusted to have that sender authorized, so they are not eligible
  // for billing delivery.
  const candidates = (isBillingEvent(payload)
    ? ["resend" as ProviderId]
    : [preferredProvider, ...FALLBACK_PROVIDER_ORDER]).filter(
    (provider, index, items) => items.indexOf(provider) === index
  ) as ProviderId[];

  for (const provider of candidates) {
    const credentials =
      scopedDb && tenantId ? await loadTenantCredentials(scopedDb, tenantId, provider) : {};

    if (provider === "resend") {
      const apiKey = credentials.apiKey || process.env.RESEND_API_KEY || "";
      if (!apiKey) continue;
      const resolvedCredentials = { ...credentials, apiKey };
      const fromAddress = pickFromAddress(payload, resolvedCredentials);
      if (!fromAddress) continue;
      return {
        provider,
        tenantId,
        credentials: resolvedCredentials,
        fromAddress,
      };
    }

    if (["brevo", "sendgrid", "mailgun", "mailgram"].includes(provider) && credentials.apiKey) {
      const fromAddress = pickFromAddress(payload, credentials);
      if (!fromAddress) continue;
      return {
        provider,
        tenantId,
        credentials,
        fromAddress,
      };
    }

    if (provider === "aws-ses" && credentials.accessKey && credentials.secretKey && credentials.region) {
      const fromAddress = pickFromAddress(payload, credentials);
      if (!fromAddress) continue;
      return {
        provider,
        tenantId,
        credentials,
        fromAddress,
      };
    }
  }

  return null;
}

async function sendWithResend(payload: SendEmailPayload, provider: ResolvedProvider, html: string, text: string, idempotencyKey: string) {
  const resend = new Resend(provider.credentials.apiKey);
  const { data, error } = await resend.emails.send(
    {
      from: provider.fromAddress,
      to: toRecipientList(payload.to),
      cc: payload.cc,
      bcc: payload.bcc,
      replyTo: payload.replyTo,
      subject: payload.subject,
      html,
      text,
      tags: payload.tags,
      attachments: payload.attachments?.map((attachment) => ({
        filename: attachment.filename,
        content: Buffer.from(attachment.content, "base64"),
        contentType: attachment.contentType,
      })),
      scheduledAt: payload.scheduledAt,
    },
    { idempotencyKey }
  );

  if (error) {
    return { ok: false as const, error: error.message || "Resend send failed" };
  }

  return { ok: true as const, providerMessageId: data?.id || null };
}

async function sendWithBrevo(payload: SendEmailPayload, provider: ResolvedProvider, html: string, text: string) {
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "api-key": provider.credentials.apiKey,
    },
    body: JSON.stringify({
      sender: {
        name: provider.credentials.fromName || undefined,
        email: provider.credentials.fromEmail || provider.fromAddress.replace(/^.*<([^>]+)>.*$/, "$1"),
      },
      to: toRecipientList(payload.to).map((email) => ({ email })),
      cc: payload.cc?.map((email) => ({ email })),
      bcc: payload.bcc?.map((email) => ({ email })),
      replyTo: payload.replyTo ? { email: payload.replyTo } : undefined,
      subject: payload.subject,
      htmlContent: html,
      textContent: text,
      attachment: payload.attachments?.map((attachment) => ({
        name: attachment.filename,
        content: attachment.content,
      })),
      tags: payload.tags?.map((tag) => `${tag.name}:${tag.value}`),
    }),
  });

  const body = await response.text();
  let parsed: any = null;
  try { parsed = JSON.parse(body); } catch {}
  if (!response.ok) {
    return { ok: false as const, error: parsed?.message || `Brevo send failed (${response.status})` };
  }

  return { ok: true as const, providerMessageId: parsed?.messageId || null };
}

async function sendWithSendGrid(payload: SendEmailPayload, provider: ResolvedProvider, html: string, text: string) {
  const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${provider.credentials.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      personalizations: [{
        to: toRecipientList(payload.to).map((email) => ({ email })),
        cc: payload.cc?.map((email) => ({ email })),
        bcc: payload.bcc?.map((email) => ({ email })),
        custom_args: Object.fromEntries((payload.tags || []).map((tag) => [tag.name, tag.value])),
      }],
      from: {
        email: provider.credentials.fromEmail || provider.fromAddress.replace(/^.*<([^>]+)>.*$/, "$1"),
        name: provider.credentials.fromName || undefined,
      },
      reply_to: payload.replyTo ? { email: payload.replyTo } : undefined,
      subject: payload.subject,
      content: [
        { type: "text/plain", value: text },
        { type: "text/html", value: html },
      ],
      attachments: payload.attachments?.map((attachment) => ({
        content: attachment.content,
        filename: attachment.filename,
        type: attachment.contentType,
        disposition: "attachment",
      })),
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    return { ok: false as const, error: errorText || `SendGrid send failed (${response.status})` };
  }

  return { ok: true as const, providerMessageId: response.headers.get("x-message-id") || null };
}

async function sendWithMailgun(payload: SendEmailPayload, provider: ResolvedProvider, html: string, text: string) {
  const domain = provider.credentials.domain;
  if (!domain) return { ok: false as const, error: "Mailgun domain is required" };

  const baseUrl = provider.credentials.region === "eu" ? "https://api.eu.mailgun.net" : "https://api.mailgun.net";
  const form = new FormData();
  form.set("from", provider.fromAddress);
  for (const recipient of toRecipientList(payload.to)) form.append("to", recipient);
  for (const cc of payload.cc || []) form.append("cc", cc);
  for (const bcc of payload.bcc || []) form.append("bcc", bcc);
  if (payload.replyTo) form.set("h:Reply-To", payload.replyTo);
  form.set("subject", payload.subject);
  form.set("html", html);
  form.set("text", text);
  for (const attachment of payload.attachments || []) {
    form.append(
      "attachment",
      new Blob([Buffer.from(attachment.content, "base64")], { type: attachment.contentType || "application/octet-stream" }),
      attachment.filename
    );
  }

  const response = await fetch(`${baseUrl}/v3/${encodeURIComponent(domain)}/messages`, {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`api:${provider.credentials.apiKey}`).toString("base64"),
    },
    body: form,
  });

  const body = await response.text();
  let parsed: any = null;
  try { parsed = JSON.parse(body); } catch {}
  if (!response.ok) {
    return { ok: false as const, error: parsed?.message || body || `Mailgun send failed (${response.status})` };
  }

  return { ok: true as const, providerMessageId: parsed?.id || null };
}

async function sendWithMailgram(payload: SendEmailPayload, provider: ResolvedProvider, html: string, text: string) {
  const baseUrl = provider.credentials.baseUrl || "https://api.mailgram.com";
  const response = await fetch(`${baseUrl.replace(/\/$/, "")}/send`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${provider.credentials.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: provider.fromAddress,
      to: toRecipientList(payload.to),
      cc: payload.cc,
      bcc: payload.bcc,
      replyTo: payload.replyTo,
      subject: payload.subject,
      html,
      text,
      attachments: payload.attachments,
      tags: payload.tags,
    }),
  });

  const body = await response.text();
  let parsed: any = null;
  try { parsed = JSON.parse(body); } catch {}
  if (!response.ok) {
    return { ok: false as const, error: parsed?.error || body || `Mailgram send failed (${response.status})` };
  }

  return { ok: true as const, providerMessageId: parsed?.id || parsed?.messageId || null };
}

function hmac(key: Buffer | string, value: string) {
  return createHmac("sha256", key).update(value, "utf8").digest();
}

function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function awsSignatureKey(secretKey: string, dateStamp: string, region: string, service: string) {
  const kDate = hmac(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  return hmac(kService, "aws4_request");
}

async function sendWithAwsSes(payload: SendEmailPayload, provider: ResolvedProvider, html: string, text: string) {
  const region = provider.credentials.region || "us-east-1";
  const endpoint = `https://email.${region}.amazonaws.com/v2/email/outbound-emails`;
  const url = new URL(endpoint);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const body = JSON.stringify({
    FromEmailAddress: provider.fromAddress,
    Destination: {
      ToAddresses: toRecipientList(payload.to),
      CcAddresses: payload.cc || [],
      BccAddresses: payload.bcc || [],
    },
    ReplyToAddresses: payload.replyTo ? [payload.replyTo] : undefined,
    Content: {
      Simple: {
        Subject: { Data: payload.subject, Charset: "UTF-8" },
        Body: {
          Text: { Data: text, Charset: "UTF-8" },
          Html: { Data: html, Charset: "UTF-8" },
        },
      },
    },
    EmailTags: payload.tags?.map((tag) => ({ Name: tag.name, Value: tag.value })),
  });

  const payloadHash = sha256(body);
  const canonicalHeaders = `content-type:application/json\nhost:${url.host}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-amz-date";
  const canonicalRequest = ["POST", url.pathname, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const credentialScope = `${dateStamp}/${region}/ses/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, sha256(canonicalRequest)].join("\n");
  const signingKey = awsSignatureKey(provider.credentials.secretKey, dateStamp, region, "ses");
  const signature = createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");
  const authorization = `AWS4-HMAC-SHA256 Credential=${provider.credentials.accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Amz-Date": amzDate,
      Authorization: authorization,
    },
    body,
  });

  const responseBody = await response.text();
  let parsed: any = null;
  try { parsed = JSON.parse(responseBody); } catch {}
  if (!response.ok) {
    return { ok: false as const, error: parsed?.message || responseBody || `AWS SES send failed (${response.status})` };
  }

  return { ok: true as const, providerMessageId: parsed?.MessageId || null };
}

async function dispatchEmail(payload: SendEmailPayload, provider: ResolvedProvider, html: string, text: string, idempotencyKey: string) {
  switch (provider.provider) {
    case "resend":
      return sendWithResend(payload, provider, html, text, idempotencyKey);
    case "brevo":
      return sendWithBrevo(payload, provider, html, text);
    case "sendgrid":
      return sendWithSendGrid(payload, provider, html, text);
    case "mailgun":
      return sendWithMailgun(payload, provider, html, text);
    case "mailgram":
      return sendWithMailgram(payload, provider, html, text);
    case "aws-ses":
      return sendWithAwsSes(payload, provider, html, text);
    default:
      return { ok: false as const, error: `Email provider ${provider.provider} is not supported for outbound sending yet` };
  }
}

export async function sendEmail(
  payload: SendEmailPayload,
  options?: {
    idempotencyKey?: string;
    sourceLogId?: string;
    /** Sanitized workflow facts for verified workflow retries only. */
    workflowData?: Record<string, string | number | undefined>;
  }
) {
  const resolvedProvider = await resolveProvider(payload);
  if (!resolvedProvider) {
    return {
      ok: false as const,
      response: Response.json({ error: "No configured outbound email provider is available" }, { status: 503 }),
    };
  }

  const recipients = toRecipientList(payload.to);
  const templateName = payload.templateName || payload.template?.templateName;
  // Tag values such as `tenant.welcome` are valid workflow identifiers but not
  // valid provider tags; sanitize before any transport sees them.
  const normalizedPayload = payload.tags ? { ...payload, tags: sanitizeTags(payload.tags) } : payload;
  const html = buildHtmlBody(payload);
  const text = buildTextBody(payload);
  const idempotencyKey = options?.idempotencyKey || null;
  // Log metadata deliberately excludes the rendered HTML, template body and
  // request payload; email logs must never become a secondary record store.
    const metadata = {
    hasAttachments: Boolean(payload.attachments?.length),
    sourceLogId: options?.sourceLogId || null,
    event: templateName || null,
    scope: resolvedProvider.tenantId ? "tenant" : "platform",
    data: options?.workflowData
      ? Object.fromEntries(
          Object.entries(options.workflowData).filter(
            ([, value]) =>
              typeof value === "string" || typeof value === "number" || typeof value === "boolean",
          ),
        )
      : undefined,
    idempotencyKey,
  };

  const logDb =
    (resolvedProvider.tenantId
      ? await getTenantDb({ tenantId: resolvedProvider.tenantId }).catch(() => null)
      : null) || platformDb;

  if (idempotencyKey) {
    const existing = await logDb.query.emailSendLog.findFirst({
      where: and(
        eq(emailSendLog.template, templateName || (payload.template ? "rich" : payload.html ? "html" : "text")),
        eq(emailSendLog.toAddress, recipients.join(",")),
        sql`${emailSendLog.metadata} ->> 'idempotencyKey' = ${idempotencyKey}`,
      ),
      columns: { id: true, status: true, provider: true, providerMessageId: true },
    }).catch(() => null);
    if (existing && ["queued", "sent", "delivered"].includes(String(existing.status || ""))) {
      return {
        ok: true as const,
        data: {
          logId: existing.id,
          messageId: existing.providerMessageId || null,
          provider: existing.provider || resolvedProvider.provider,
          deduped: true,
        },
        response: Response.json({
          ok: true,
          logId: existing.id,
          messageId: existing.providerMessageId || null,
          provider: existing.provider || resolvedProvider.provider,
          deduped: true,
        }),
      };
    }
  }

  const [logRow] = await logDb
    .insert(emailSendLog)
    .values({
      tenantId: resolvedProvider.tenantId,
      toAddress: recipients.join(","),
      fromAddress: resolvedProvider.fromAddress,
      subject: payload.subject,
      template: templateName || (payload.template ? "rich" : payload.html ? "html" : "text"),
      status: "queued",
      provider: resolvedProvider.provider,
      metadata,
    })
    .returning({ id: emailSendLog.id });

  const logId = logRow.id;
  // App-level dedupe uses the stable workflow key above. Provider-level
  // idempotency is per log row so a failed attempt never poisons every retry
  // with a cached provider error.
  const dispatchIdempotencyKey = `${idempotencyKey || "email-log"}/${logId}`;
  const result = await dispatchEmail(normalizedPayload, resolvedProvider, html, text, dispatchIdempotencyKey);

  if (!result.ok) {
    await logDb
      .update(emailSendLog)
      .set({ status: "failed", error: String(result.error || "Failed to send email"), updatedAt: new Date() })
      .where(eq(emailSendLog.id, logId));

    return {
      ok: false as const,
      response: Response.json(
        { error: result.error || "Failed to send email", logId, provider: resolvedProvider.provider },
        { status: 502 }
      ),
    };
  }

  await logDb
    .update(emailSendLog)
    .set({
      status: "sent",
      provider: resolvedProvider.provider,
      providerMessageId: result.providerMessageId || null,
      error: null,
      updatedAt: new Date(),
    })
    .where(eq(emailSendLog.id, logId));

  return {
    ok: true as const,
    data: {
      success: true,
      id: result.providerMessageId,
      logId,
      provider: resolvedProvider.provider,
    },
  };
}
