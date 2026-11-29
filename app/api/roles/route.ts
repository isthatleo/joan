import { NextRequest, NextResponse } from "next/server";
import { RoleService } from "@/lib/services/role.service";
import { canAccessTenantData, getRequestUserFromHeaders, normalizeRole } from "@/lib/api/tenant-access";
import { getPlanLimitWarningResponse } from "@/lib/tenant-plan-usage";
import { z } from "zod";

const service = new RoleService();

const createRoleSchema = z.object({
  name: z.string().min(1),
  tenantId: z.string().optional(),
});

const updateRoleSchema = z.object({
  name: z.string().min(1).optional(),
});

export type RoleRouteCaller = {
  id: string;
  tenantId?: string | null;
  roles: string[];
};

function isSuperAdmin(caller: Pick<RoleRouteCaller, "roles">) {
  return caller.roles.some((role) => normalizeRole(role) === "super_admin");
}

function isHospitalAdmin(caller: Pick<RoleRouteCaller, "roles">) {
  return caller.roles.some((role) => normalizeRole(role) === "hospital_admin");
}

function ownTenantId(caller: Pick<RoleRouteCaller, "tenantId">) {
  return caller.tenantId?.toString() || null;
}

/** Used by every roles-route read/write to keep non-super-admins inside their tenant. */
export function canAccessRoleInTenant(
  caller: Pick<RoleRouteCaller, "tenantId" | "roles">,
  roleTenantId?: string | null,
) {
  return canAccessTenantData(
    { isSuperAdmin: isSuperAdmin(caller), tenantId: ownTenantId(caller) },
    roleTenantId?.toString() || null,
  );
}

async function resolveCurrentUser(request: NextRequest): Promise<RoleRouteCaller | null> {
  const { user, roles } = await getRequestUserFromHeaders(request.headers);
  if (!user?.id) return null;
  return { id: user.id, tenantId: user.tenantId, roles: roles.map(normalizeRole) };
}

export async function GET(request: NextRequest) {
  try {
    const caller = await resolveCurrentUser(request);
    if (!caller) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const search = searchParams.get("search") || undefined;
    const limit = searchParams.get("limit") ? parseInt(searchParams.get("limit")!) : 50;
    const offset = searchParams.get("offset") ? parseInt(searchParams.get("offset")!) : 0;
    const superAdmin = isSuperAdmin(caller);
    const userTenantId = ownTenantId(caller);

    // Get single role
    if (id) {
      const role = await service.getRole(id);
      if (!role || role.deletedAt != null) {
        return NextResponse.json({ error: "Role not found" }, { status: 404 });
      }
      if (!canAccessRoleInTenant(caller, role.tenantId)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      return NextResponse.json(role);
    }

    if (!superAdmin && !userTenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const roleList = await service.getAllRoles({
      search,
      tenantId: superAdmin ? undefined : userTenantId || undefined,
      limit,
      offset,
    });
    return NextResponse.json(roleList);
  } catch (error) {
    console.error("Error fetching roles:", error);
    return NextResponse.json({ error: "Failed to fetch roles" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const caller = await resolveCurrentUser(request);
    if (!caller) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const superAdmin = isSuperAdmin(caller);
    if (!superAdmin && !isHospitalAdmin(caller)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const data = await request.json();
    const validatedData = createRoleSchema.parse(data);

    if (!superAdmin) {
      const ownTenant = ownTenantId(caller);
      if (!ownTenant || (validatedData.tenantId && validatedData.tenantId !== ownTenant)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      validatedData.tenantId = ownTenant;
    }

    const role = await service.createRole(validatedData);
    const createdRole = role[0];
    const createdTenantId = createdRole?.tenantId?.toString() || validatedData.tenantId;
    const planWarning = createdTenantId ? await getPlanLimitWarningResponse(createdTenantId, "staff") : {};
    return NextResponse.json({
      ...(createdRole && typeof createdRole === "object" ? createdRole : {}),
      ...planWarning,
    }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid data", details: error.issues }, { status: 400 });
    }
    console.error("Error creating role:", error);
    return NextResponse.json({ error: "Failed to create role" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const caller = await resolveCurrentUser(request);
    if (!caller) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const superAdmin = isSuperAdmin(caller);
    if (!superAdmin && !isHospitalAdmin(caller)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Role ID required" }, { status: 400 });
    }

    const existing = await service.getRole(id);
    if (!existing || existing.deletedAt != null) {
      return NextResponse.json({ error: "Role not found" }, { status: 404 });
    }
    if (!canAccessRoleInTenant(caller, existing.tenantId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const data = await request.json();
    const validatedData = updateRoleSchema.parse(data);
    const role = await service.updateRole(id, validatedData);
    if (role.length === 0) {
      return NextResponse.json({ error: "Role not found" }, { status: 404 });
    }

    return NextResponse.json(role[0]);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid data", details: error.issues }, { status: 400 });
    }
    console.error("Error updating role:", error);
    return NextResponse.json({ error: "Failed to update role" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const caller = await resolveCurrentUser(request);
    if (!caller) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const superAdmin = isSuperAdmin(caller);
    if (!superAdmin && !isHospitalAdmin(caller)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Role ID required" }, { status: 400 });
    }

    const existing = await service.getRole(id);
    if (!existing || existing.deletedAt != null) {
      return NextResponse.json({ error: "Role not found" }, { status: 404 });
    }
    if (!canAccessRoleInTenant(caller, existing.tenantId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await service.deleteRole(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting role:", error);
    return NextResponse.json({ error: "Failed to delete role" }, { status: 500 });
  }
}
