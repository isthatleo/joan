import { NextRequest, NextResponse } from "next/server";
import { getTenantAccess, tenantAccessResponse } from "@/lib/api/tenant-access";
import { getTenantPlanUsage } from "@/lib/tenant-plan-usage";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const access = await getTenantAccess(request, slug);
    if (!access.ok || !access.tenant) return tenantAccessResponse(access);

    const usage = await getTenantPlanUsage(access.tenant.id);
    return NextResponse.json(usage, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("Error fetching tenant plan usage:", error);
    return NextResponse.json({ error: "Failed to fetch plan usage" }, { status: 500 });
  }
}
