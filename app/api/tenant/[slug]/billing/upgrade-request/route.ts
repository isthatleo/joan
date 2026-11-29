import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull, or } from "drizzle-orm";
import { z } from "zod";
import { getTenantAccess, tenantAccessResponse } from "@/lib/api/tenant-access";
import { db, platformDb } from "@/lib/db";
import { auditLogs, notifications, roles, userRoles, users } from "@/lib/db/schema";
import { resolvePlan } from "@/lib/platform-billing";
import { getTenantPlanUsage } from "@/lib/tenant-plan-usage";
import { sendPlatformWorkflowEmail } from "@/lib/email/notify";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  planCode: z.string().trim().min(1),
  note: z.string().trim().max(1000).optional(),
});

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const access = await getTenantAccess(request, slug);
    if (!access.ok || !access.tenant) return tenantAccessResponse(access);
    if (!access.canEditSettings) {
      return NextResponse.json({ error: "Hospital admin access required" }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid upgrade request", details: parsed.error.issues }, { status: 400 });
    }

    const requestedPlan = await resolvePlan(parsed.data.planCode).catch(() => null);
    if (!requestedPlan) {
      return NextResponse.json({ error: "Requested plan not found in catalog" }, { status: 400 });
    }

    const usage = await getTenantPlanUsage(access.tenant.id);
    const now = new Date().toISOString();
    const actor = access.user;
    const requestSummary = {
      tenantId: access.tenant.id,
      tenantSlug: access.tenant.slug,
      tenantName: access.tenant.name,
      currentPlanCode: usage.plan.code,
      requestedPlanCode: requestedPlan.code,
      requestedPlanName: requestedPlan.name,
      note: parsed.data.note || "",
      requestedAt: now,
      requestedBy: actor ? { id: actor.id, email: actor.email, name: actor.fullName || actor.email } : null,
      actionUrl: "/super-admin/billing",
    };

    const superAdmins = await platformDb
      .select({ id: users.id, email: users.email, fullName: users.fullName })
      .from(users)
      .leftJoin(userRoles, eq(userRoles.userId, users.id))
      .leftJoin(roles, eq(roles.id, userRoles.roleId))
      .where(and(isNull(users.deletedAt), eq(users.isActive, true), or(eq(users.role, "super_admin"), eq(roles.name, "super_admin"))))
      .catch(() => []);

    const uniqueIds = [...new Set(superAdmins.map((row) => row.id).filter(Boolean))];
    // Send through the authoritative platform recipient check; never trust the
    // active branch role lookup alone for platform email delivery.
    for (const admin of superAdmins.filter((row) => row.email)) {
      await sendPlatformWorkflowEmail({
        to: { email: admin.email!, name: admin.fullName || undefined },
        event: "platform.upgrade_request",
        data: {
          currentPlan: usage.plan.name,
          requestedPlan: requestedPlan.name,
          requestedBy: actor?.fullName || actor?.email || undefined,
        },
      }).catch(() => null);
    }
    if (uniqueIds.length) {
      await platformDb.insert(notifications).values(uniqueIds.map((userId) => ({
        userId,
        tenantId: access.tenant!.id,
        type: "plan_upgrade_request",
        title: "Plan upgrade requested",
        message: `${access.tenant!.name} requested an upgrade to ${requestedPlan.name}.`,
        metadata: requestSummary,
        read: false,
      })));
    }

    await db.insert(auditLogs).values({
      tenantId: access.tenant.id,
      userId: actor?.id || null,
      action: "billing.plan_upgrade_requested",
      entity: "tenant",
      entityId: access.tenant.id,
      metadata: requestSummary,
    }).catch(() => null);

    return NextResponse.json({
      ok: true,
      request: requestSummary,
      notifiedSuperAdmins: uniqueIds.length,
    }, { status: 201 });
  } catch (error) {
    console.error("Error creating upgrade request:", error);
    return NextResponse.json({ error: "Failed to create upgrade request" }, { status: 500 });
  }
}
