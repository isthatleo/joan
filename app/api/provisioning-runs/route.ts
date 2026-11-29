import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getRequestUser } from "@/lib/api/tenant-access";
import { platformDb } from "@/lib/db";
import { provisioningRuns, tenants } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = Math.min(parseInt(searchParams.get("limit") || "5"), 20);

    const caller = await getRequestUser(request);
    if (!caller.isSuperAdmin && !caller.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userTenantId = caller.user?.tenantId?.toString();
    if (!caller.isSuperAdmin && !userTenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let query: any = platformDb
      .select({
        id: provisioningRuns.id,
        status: provisioningRuns.status,
        stage: provisioningRuns.stage,
        errorMessage: provisioningRuns.errorMessage,
        metadata: provisioningRuns.metadata,
        startedAt: provisioningRuns.startedAt,
        completedAt: provisioningRuns.completedAt,
        tenant: {
          id: tenants.id,
          name: tenants.name,
          slug: tenants.slug,
        },
      })
      .from(provisioningRuns)
      .leftJoin(tenants, eq(provisioningRuns.tenantId, tenants.id));
    if (!caller.isSuperAdmin) {
      query = query.where(eq(provisioningRuns.tenantId, userTenantId!));
    }

    const runs = await query.orderBy(desc(provisioningRuns.startedAt)).limit(limit);
    return NextResponse.json(runs);
  } catch (error) {
    console.error("[provisioning-runs] failed:", error);
    return NextResponse.json({ error: "Failed to fetch provisioning runs" }, { status: 500 });
  }
}
