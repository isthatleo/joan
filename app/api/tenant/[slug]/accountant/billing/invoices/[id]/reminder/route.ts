import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import {getTenantIdBySlug, verifyTenantMembership } from "@/lib/accountant/server";
import { db } from "@/lib/db";
import { parseJsonBody, validateFinancePayload } from "@/lib/accountant/finance-api";
import { reminderSchema } from "@/lib/accountant/route-schemas";
import { sendTenantWorkflowEmail } from "@/lib/email/notify";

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

    const jsonResult = await parseJsonBody(request);
    if (!jsonResult.ok) return jsonResult.response;
    const parsed = validateFinancePayload(reminderSchema, jsonResult.data);
    if (!parsed.ok) return parsed.response;

    const invoiceRows = await db.$queryRaw`
      SELECT i.id, i.amount_due, i.due_date, i.patient_id, p.email, p.full_name
      FROM invoices i
      LEFT JOIN patients p ON i.patient_id = p.id
      WHERE i.id = ${id} AND i.tenant_id = ${tenantId}
      LIMIT 1
    `;
    const invoice = (invoiceRows as any[])[0];

    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    const to = parsed.data.to || invoice.email;
    if (!to) {
      return NextResponse.json({ error: "No recipient email available for this invoice" }, { status: 409 });
    }

    const sendResult = await sendTenantWorkflowEmail({
      tenantId,
      slug,
      to: { email: to, allowPatient: true, allowRegistryContact: true },
      event: "tenant.invoice.overdue",
      data: {
        invoiceNumber: id,
        dueDate: invoice.due_date ? String(invoice.due_date) : undefined,
        amount: invoice.amount_due ? String(invoice.amount_due) : undefined,
      },
    });

    if (!sendResult.ok) {
      return NextResponse.json(
        { error: "Recipient could not be verified for this workspace." },
        { status: 409 },
      );
    }

    return NextResponse.json({ ...sendResult, success: true }, { status: 201 });
  } catch (error) {
    console.error("Failed to send invoice reminder:", error);
    return NextResponse.json({ error: "Failed to send invoice reminder" }, { status: 500 });
  }
}
