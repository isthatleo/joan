import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { NotificationService } from "@/lib/notification-service";
import { getTenantWorkflowSettings, isWorkflowAutomationAllowed } from "@/lib/tenant-workflows";

export async function POST(request: NextRequest) {
  try {
    // This is a cron-triggered bulk-notification job (potentially platform-wide),
    // not a user-facing action — require the same fail-closed worker secret
    // pattern used elsewhere rather than leaving it callable by anyone.
    const secret = process.env.APPOINTMENT_REMINDER_WORKER_SECRET;
    if (!secret) {
      console.error("[todays-appointments] APPOINTMENT_REMINDER_WORKER_SECRET is not set — refusing to run.");
      return NextResponse.json({ error: "Appointment reminder worker is not configured" }, { status: 503 });
    }
    const provided = request.headers.get("x-appointment-reminder-secret") || "";
    const providedBuf = Buffer.from(provided);
    const secretBuf = Buffer.from(secret);
    const matches = providedBuf.length === secretBuf.length && crypto.timingSafeEqual(providedBuf, secretBuf);
    if (!matches) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const slug = typeof body?.slug === "string" ? body.slug.trim() : "";
    const scopedTenantIds: string[] = [];

    if (slug) {
      const [tenant] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, slug)).limit(1);
      if (!tenant) {
        return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
      }

      const workflow = await getTenantWorkflowSettings(tenant.id);
      if (!isWorkflowAutomationAllowed(workflow, "appointmentReminders", "reminderNotifications", "patientNotifications")) {
        return NextResponse.json({
          success: true,
          suppressed: true,
          message: "Appointment reminder workflow is disabled for this tenant",
          notifications: 0,
        });
      }
      scopedTenantIds.push(tenant.id);
    } else {
      const activeTenants = await db
        .select({ id: tenants.id })
        .from(tenants)
        .where(and(eq(tenants.isActive, true), isNull(tenants.deletedAt)))
        .catch(() => []);
      scopedTenantIds.push(...activeTenants.map((tenant) => tenant.id));
    }

    // Generate notifications one tenant at a time so no tenant can receive
    // another tenant's appointment data through this worker.
    let notificationCount = 0;
    for (const tenantId of scopedTenantIds) {
      const created = await NotificationService.notifyTodaysAppointments(tenantId);
      notificationCount += created.length;
    }
    return NextResponse.json({
      success: true,
      message: `Generated ${notificationCount} appointment notifications`,
      notifications: notificationCount
    });
  } catch (error) {
    console.error("Error generating today's appointment notifications:", error);
    return NextResponse.json(
      { error: "Failed to generate appointment notifications" },
      { status: 500 }
    );
  }
}
