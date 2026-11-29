import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import {getTenantIdBySlug, verifyTenantMembership } from "@/lib/accountant/server";
import { db } from "@/lib/db";
import { emailSendLog } from "@/lib/db/schema";
import { sendEmail } from "@/lib/email/send-email";
import {
  sendPlatformInvoiceWorkflowEmail,
  sendPlatformWorkflowEmail,
  sendTenantWorkflowEmail,
} from "@/lib/email/notify";
import {
  WORKFLOW_EVENTS,
  workflowEventScope,
  type WorkflowEvent,
} from "@/lib/email/catalog";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string; id: string }> }
) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { slug, id } = await params;
    const tenantId = await getTenantIdBySlug(slug);
    if (!tenantId) {
      return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
    }
    const membership = await verifyTenantMembership(session, tenantId);
    if (!membership.ok) {
      return NextResponse.json({ error: membership.status === 401 ? "Unauthorized" : "Forbidden" }, { status: membership.status });
    }

    const [logEntry] = await db
      .select()
      .from(emailSendLog)
      .where(and(eq(emailSendLog.id, id), eq(emailSendLog.tenantId, tenantId)))
      .limit(1);

    if (!logEntry) {
      return NextResponse.json({ error: "Email log entry not found" }, { status: 404 });
    }

    const metadata = (logEntry.metadata && typeof logEntry.metadata === "object" ? logEntry.metadata : {}) as Record<string, unknown>;
    const event = typeof metadata.event === "string" ? metadata.event : "";
    if (!WORKFLOW_EVENTS.includes(event as WorkflowEvent)) {
      return NextResponse.json(
        { error: "Only verified workflow emails can be resent from this log" },
        { status: 409 },
      );
    }

    const workflowEvent = event as WorkflowEvent;
    const recipient = String(logEntry.toAddress || "").trim();
    if (!recipient) {
      return NextResponse.json({ error: "Email log recipient is not retryable" }, { status: 409 });
    }

    const data = (metadata.data && typeof metadata.data === "object" ? metadata.data : {}) as Record<string, string | number | undefined>;
    const eventScope = workflowEventScope(workflowEvent);

    // A retry reuses the logged recipient. It never fans a tenant-scoped
    // request out to every platform admin, and never promotes a registry
    // billing address into an admin recipient.
    const result =
      eventScope === "platform"
        ? await sendPlatformWorkflowEmail({ to: { email: recipient }, event: workflowEvent, data })
        : eventScope === "platform-invoice"
          ? await sendPlatformInvoiceWorkflowEmail({
              tenantId,
              slug,
              billingEmail: recipient,
              event: workflowEvent as "platform.invoice.created" | "platform.invoice.paid" | "platform.invoice.overdue",
              data,
            })
          : await sendTenantWorkflowEmail({
              tenantId,
              slug,
              to: { email: recipient },
              event: workflowEvent,
              data,
            });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 409 });
    }

    return NextResponse.json({ ok: true, provider: result.provider, messageId: result.messageId }, { status: 201 });
  } catch (error) {
    console.error("Failed to resend email:", error);
    return NextResponse.json({ error: "Failed to resend email" }, { status: 500 });
  }
}
