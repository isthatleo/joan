import { NextRequest, NextResponse } from "next/server";
import { AdminService } from "@/lib/services/admin.service";
import { canAccessTenantData, getRequestUserFromHeaders, normalizeRole } from "@/lib/api/tenant-access";
import { getPlanLimitWarningResponse } from "@/lib/tenant-plan-usage";

const service = new AdminService();

export type StaffRouteCaller = {
  id: string;
  tenantId?: string | null;
  roles: string[];
};

function isSuperAdmin(caller: Pick<StaffRouteCaller, "roles">) {
  return caller.roles.some((role) => normalizeRole(role) === "super_admin");
}

function isHospitalAdmin(caller: Pick<StaffRouteCaller, "roles">) {
  return caller.roles.some((role) => normalizeRole(role) === "hospital_admin");
}

function ownTenantId(caller: Pick<StaffRouteCaller, "tenantId">) {
  return caller.tenantId?.toString() || null;
}

/** An explicit super-admin role is required for any cross-tenant staff write. */
export function canManageStaffInTenant(
  caller: Pick<StaffRouteCaller, "tenantId" | "roles">,
  targetTenantId?: string | null,
) {
  if (isSuperAdmin(caller)) return true;
  return isHospitalAdmin(caller) && canAccessTenantData(
    { isSuperAdmin: false, tenantId: ownTenantId(caller) },
    targetTenantId?.toString() || null,
  );
}

async function resolveCurrentUser(request: NextRequest): Promise<StaffRouteCaller | null> {
  const { user, roles } = await getRequestUserFromHeaders(request.headers);
  if (!user?.id) return null;
  return { id: user.id, tenantId: user.tenantId, roles: roles.map(normalizeRole) };
}

export async function GET(request: NextRequest) {
  try {
    const caller = await resolveCurrentUser(request);
    if (!caller) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userTenantId = ownTenantId(caller);
    if (!userTenantId || !canManageStaffInTenant(caller, userTenantId)) {
      return NextResponse.json({ error: "Tenant not found or user not authenticated" }, { status: 403 });
    }

    const staff = await service.getStaffList(userTenantId);
    return NextResponse.json(staff);
  } catch (error) {
    console.error("Error fetching staff:", error);
    return NextResponse.json({ error: "Failed to fetch staff" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const caller = await resolveCurrentUser(request);
    if (!caller) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const data = await request.json();
    const targetTenantId = data?.tenantId?.toString() || ownTenantId(caller);
    if (!canManageStaffInTenant(caller, targetTenantId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!isSuperAdmin(caller)) {
      const ownTenant = ownTenantId(caller);
      if (!ownTenant || (data?.tenantId && data.tenantId !== ownTenant)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      data.tenantId = ownTenant;
    }

    const staff = await service.createStaff(data);
    // Plan limits are advisory: the staff record has already been created.
    const createdTenantId = staff[0]?.tenantId?.toString() || targetTenantId;
    const planWarning = createdTenantId ? await getPlanLimitWarningResponse(createdTenantId, "staff") : {};
    return NextResponse.json({ staff, ...planWarning }, { status: 201 });
  } catch (error) {
    console.error("Error creating staff:", error);
    return NextResponse.json({ error: "Failed to create staff" }, { status: 500 });
  }
}
