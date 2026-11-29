import { NextRequest, NextResponse } from "next/server";
import { createEmergencyAlert, getEmergencyAlerts, getTenantBySlug, requireReceptionistAccess } from "@/lib/receptionist/data";
import { sendTenantCollaborationAlert } from "@/lib/integrations/collaboration";
import { getTenantWorkflowSettings, isWorkflowAutomationAllowed } from "@/lib/tenant-workflows";
import { sendTenantRoleWorkflowEmail } from "@/lib/email/notify";

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const tenant = await getTenantBySlug(slug);
    if (!tenant) {
      return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
    }
    const access = await requireReceptionistAccess(request, tenant.id);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }
    const alerts = await getEmergencyAlerts(tenant.id);
    return NextResponse.json(alerts);
  } catch (error) {
    console.error("Failed to fetch emergency alerts:", error);
    return NextResponse.json({ error: "Failed to fetch emergency alerts" }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const tenant = await getTenantBySlug(slug);
    if (!tenant) {
      return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
    }
    const access = await requireReceptionistAccess(request, tenant.id);
    if (!access.ok) {
      return NextResponse.json({ error: access.error }, { status: access.status });
    }
    const payload = await request.json();
    const alert = await createEmergencyAlert(tenant.id, payload);
    const workflow = await getTenantWorkflowSettings(tenant.id);
    const announcement = [
      `Emergency level: ${alert.severity || payload?.severity || "unknown"}`,
      `Location: ${alert.location || payload?.location || "unspecified"}`,
      `Type: ${alert.type || payload?.type || "general"}`,
    ].join("\n");
    const collaborationResults = isWorkflowAutomationAllowed(workflow, "emergencyTeamNotification", "staffNotifications")
      ? await sendTenantCollaborationAlert(tenant.id, announcement, { title: "Emergency alert raised" })
      : [];
    await sendTenantRoleWorkflowEmail({
      tenantId: tenant.id,
      slug: tenant.slug,
      roles: ["hospital_admin"],
      event: "tenant.alert.critical",
      data: {
        alertType: String(alert.type || payload?.type || "emergency"),
        raisedAt: new Date().toISOString(),
        area: "emergency",
      },
    }).catch(() => ({ recipients: 0, sent: 0, failed: 0 }));
    return NextResponse.json({
      ...alert,
      collaborationResults,
      workflowSuppressed: !isWorkflowAutomationAllowed(workflow, "emergencyTeamNotification", "staffNotifications"),
    });
  } catch (error) {
    console.error("Failed to create emergency alert:", error);
    return NextResponse.json({ error: "Failed to create emergency alert" }, { status: 500 });
  }
}
