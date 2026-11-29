import { NextRequest, NextResponse } from "next/server";
import { UserService } from "@/lib/services/user.service";
import { canAccessTenantData, getRequestUserFromHeaders, normalizeRole } from "@/lib/api/tenant-access";
import { z } from "zod";

const service = new UserService();

const createUserSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(1),
  passwordHash: z.string().optional(),
  tenantId: z.string().optional(),
});

const updateUserSchema = z.object({
  email: z.string().email().optional(),
  fullName: z.string().min(1).optional(),
  passwordHash: z.string().optional(),
  isActive: z.boolean().optional(),
  tenantId: z.string().optional(),
});

export type UserRouteCaller = {
  id: string;
  tenantId?: string | null;
  roles: string[];
};

function isSuperAdmin(caller: Pick<UserRouteCaller, "roles">) {
  return caller.roles.some((role) => normalizeRole(role) === "super_admin");
}

function isHospitalAdmin(caller: Pick<UserRouteCaller, "roles">) {
  return caller.roles.some((role) => normalizeRole(role) === "hospital_admin");
}

function ownTenantId(caller: Pick<UserRouteCaller, "tenantId">) {
  return caller.tenantId?.toString() || null;
}

/** Used by every users-route read/write to keep non-super-admins inside their tenant. */
export function canReadUserInTenant(
  caller: Pick<UserRouteCaller, "tenantId" | "roles">,
  targetTenantId?: string | null,
) {
  return canAccessTenantData(
    { isSuperAdmin: isSuperAdmin(caller), tenantId: ownTenantId(caller) },
    targetTenantId?.toString() || null,
  );
}

async function resolveCurrentUser(request: NextRequest): Promise<UserRouteCaller | null> {
  const { user, roles } = await getRequestUserFromHeaders(request.headers);
  if (!user?.id) return null;
  return { id: user.id, tenantId: user.tenantId, roles: roles.map(normalizeRole) };
}

function messagingRolesFor(caller: UserRouteCaller, roles: string[]) {
  const allowed = new Set<string>();
  if (isSuperAdmin(caller)) return ["hospital_admin"];
  if (roles.includes("hospital_admin")) {
    ["doctor", "nurse", "lab_technician", "pharmacist", "accountant", "receptionist"].forEach((role) => allowed.add(role));
  }
  if (roles.includes("doctor")) {
    ["hospital_admin", "nurse", "lab_technician", "pharmacist", "patient"].forEach((role) => allowed.add(role));
  }
  if (roles.includes("nurse")) allowed.add("doctor");
  if (roles.includes("patient") || roles.includes("guardian")) allowed.add("doctor");
  return Array.from(allowed);
}

export async function GET(request: NextRequest) {
  try {
    const caller = await resolveCurrentUser(request);
    if (!caller?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const search = searchParams.get("search") || undefined;
    const isActive = searchParams.get("isActive") ? searchParams.get("isActive") === "true" : undefined;
    const limit = searchParams.get("limit") ? parseInt(searchParams.get("limit")!) : 50;
    const offset = searchParams.get("offset") ? parseInt(searchParams.get("offset")!) : 0;
    const requestedRoles = searchParams.get("roles") ? searchParams.get("roles")!.split(",") : undefined;

    const superAdmin = isSuperAdmin(caller);
    const ownTenant = ownTenantId(caller);

    let targetRoles = requestedRoles;
    let targetTenantId: string | null | undefined = ownTenant;

    const messagingFilter = searchParams.get("messagingFilter") === "true";
    if (messagingFilter) {
      targetRoles = messagingRolesFor(caller, caller.roles);
      // Only an explicit super admin may message across tenants.
      targetTenantId = superAdmin ? undefined : (ownTenant ?? null);
    }
    if (!superAdmin && !ownTenant) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!superAdmin && !canReadUserInTenant(caller, targetTenantId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Get single user by ID
    if (id) {
      const user = await service.getUser(id);
      if (!user || user.deletedAt != null) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }
      if (!canReadUserInTenant(caller, user.tenantId)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
      }
      return NextResponse.json(user);
    }

    const users = await service.getAllUsers({
      search,
      tenantId: targetTenantId || undefined,
      isActive,
      limit,
      offset,
      roles: targetRoles,
    });
    return NextResponse.json(users);
  } catch (error) {
    console.error("Error fetching users:", error);
    return NextResponse.json({ error: "Failed to fetch users" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const caller = await resolveCurrentUser(request);
    if (!caller?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const superAdmin = isSuperAdmin(caller);
    if (!superAdmin && !isHospitalAdmin(caller)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const data = await request.json();
    const validatedData = createUserSchema.parse(data);

    if (!superAdmin) {
      const ownTenant = ownTenantId(caller);
      if (!ownTenant || (validatedData.tenantId && validatedData.tenantId !== ownTenant)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      validatedData.tenantId = ownTenant;
    }

    const user = await service.createUser(validatedData);
    return NextResponse.json(user[0], { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid data", details: error.issues }, { status: 400 });
    }
    console.error("Error creating user:", error);
    return NextResponse.json({ error: "Failed to create user" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const caller = await resolveCurrentUser(request);
    if (!caller?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "User ID required" }, { status: 400 });
    }

    const target = await service.getUser(id);
    if (!target || target.deletedAt != null) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const superAdmin = isSuperAdmin(caller);
    const hospitalAdmin = isHospitalAdmin(caller);
    const isSelf = caller.id === id;
    if (!superAdmin) {
      if (!canReadUserInTenant(caller, target.tenantId)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (!hospitalAdmin && !isSelf) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    const data = await request.json();
    const validatedData = updateUserSchema.parse(data);

    // Only a super admin may reassign a user to a different tenant, and non-admins
    // may not change their own active status or password hash directly here.
    if (!superAdmin) {
      delete validatedData.tenantId;
      if (isSelf && !hospitalAdmin) {
        delete validatedData.isActive;
        delete validatedData.passwordHash;
      }
    }

    const user = await service.updateUser(id, validatedData);
    if (user.length === 0) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json(user[0]);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid data", details: error.issues }, { status: 400 });
    }
    console.error("Error updating user:", error);
    return NextResponse.json({ error: "Failed to update user" }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const caller = await resolveCurrentUser(request);
    if (!caller?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const superAdmin = isSuperAdmin(caller);
    if (!superAdmin && !isHospitalAdmin(caller)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "User ID required" }, { status: 400 });
    }

    if (!superAdmin) {
      const target = await service.getUser(id);
      if (!target || target.deletedAt != null || !canReadUserInTenant(caller, target.tenantId)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
    }

    await service.deleteUser(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting user:", error);
    return NextResponse.json({ error: "Failed to delete user" }, { status: 500 });
  }
}
