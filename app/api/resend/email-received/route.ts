import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";

import { platformDb } from "@/lib/db";
import { auditLogs } from "@/lib/db/schema";
import { BILLING_FROM_EMAIL } from "@/lib/email/sender";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function shortHash(value: unknown) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return null;
  return createHash("sha256").update(text.toLowerCase()).digest("hex").slice(0, 24);
}

function recipientList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string");
}

/**
 * Resend `email.received` webhook for billing@joanhealth.tech.
 *
 * The webhook only carries metadata. Raw bodies, headers and attachments are
 * deliberately never fetched or logged here; inbound mail is not authority for
 * any tenant or platform action.
 */
export async function POST(request: NextRequest) {
  const webhookSecret =
    process.env.RESEND_RECEIVING_WEBHOOK_SECRET || process.env.RESEND_WEBHOOK_SECRET || "";
  if (!webhookSecret) {
    return NextResponse.json({ error: "Receiving webhook is not configured" }, { status: 503 });
  }

  const payload = await request.text();
  const id = request.headers.get("svix-id") || "";
  const timestamp = request.headers.get("svix-timestamp") || "";
  const signature = request.headers.get("svix-signature") || "";
  if (!id || !timestamp || !signature) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 400 });
  }

  let event: any;
  try {
    // Verification uses the webhook secret only. A placeholder keeps the SDK
    // constructor from requiring an API key in environments that only receive.
    event = new Resend(process.env.RESEND_API_KEY || "resend-webhook-only").webhooks.verify({
      payload,
      headers: { id, timestamp, signature },
      webhookSecret,
    });
  } catch {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 400 });
  }

  if (event?.type !== "email.received") {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const data = event.data && typeof event.data === "object" ? event.data : {};
  const recipients = recipientList(data.to).map((email) => email.toLowerCase());
  if (!recipients.includes(BILLING_FROM_EMAIL)) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const emailId = typeof data.email_id === "string" ? data.email_id : "";
  if (!emailId) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const existing = await platformDb.query.auditLogs
    .findFirst({
      where: and(
        eq(auditLogs.action, "billing_email.received"),
        sql`${auditLogs.metadata} ->> 'emailId' = ${emailId}`,
      ),
      columns: { id: true },
    })
    .catch(() => null);
  if (existing) return NextResponse.json({ ok: true, deduped: true });

  const subject = typeof data.subject === "string" ? data.subject : "";
  const attachments = Array.isArray(data.attachments) ? data.attachments : [];
  await platformDb.insert(auditLogs).values({
    action: "billing_email.received",
    entity: "billing_email",
    metadata: {
      emailId,
      messageIdHash: shortHash(data.message_id),
      senderHash: shortHash(data.from),
      recipientCount: recipients.length,
      hasAttachments: attachments.length > 0,
      attachmentCount: attachments.length,
      subjectLength: subject.length,
      receivedAt: typeof data.created_at === "string" ? data.created_at : null,
    },
  });

  return NextResponse.json({ ok: true });
}
