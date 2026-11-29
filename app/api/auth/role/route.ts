import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { platformDb } from "@/lib/db";
import { roles, tenants, userRoles, users } from "@/lib/db/schema";
import {
  ensurePlatformSuperAdmin,
  findTenantAppUser,
  hasVerifiedSession,
  loadPlatformIdentityByEmail,
  loadPlatformSession,
  loadTenantBranchRoleNames,
  normalizeEmail,
  normalizeRole,
  resolveTenantBranchContext,
} from "@/lib/api/tenant-access";
import {
  signTenantContext,
  TENANT_CONTEXT_COOKIE,
  tenantContextCookieOptions,
  verifyTenantContext,
} from "@/lib/tenant-db/tenant-context";

const ROLE_ORDER = [
  "super_admin",
  "hospital_admin",
  "admin",
  "doctor",
  "nurse",
  "lab_technician",
  "pharmacist",
  "accountant",
  "receptionist",
  "patient",
  "guardian",
];

function pickRole(roleNames: string[]) {
  const normalized = roleNames.map(normalizeRole).filter(Boolean);
  for (const role of ROLE_ORDER) {
    if (normalized.includes(role)) return role;
  }
  return normalized[0] || null;
}

async function jsonForTenant(
  payload: unknown,
  tenant: { id: string; slug: string } | null,
  userId?: string | null,
) {
  const response = NextResponse.json(payload);
  if (tenant) {
    const value = await signTenantContext({
      tenantId: tenant.id,
      slug: tenant.slug,
      userId: userId || null,
    }).catch(() => null);
    if (value) {
      response.cookies.set({
        name: TENANT_CONTEXT_COOKIE,
        value,
        ...tenantContextCookieOptions(),
      });
    }
  }
  return response;
}

export async function POST(request: NextRequest) {
  try {
    // Identity always comes from the authenticated session — never from the
    // request body. Tenant metadata is only a branch-routing hint; membership
    // is checked against the selected tenant branch below.
    const session = await loadPlatformSession(request.headers);
    if (!hasVerifiedSession(session)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const email = normalizeEmail(session?.user?.email);

    const body = await request.json().catch(() => ({}));
    const requestedSlug = typeof body.tenantSlug === "string" ? body.tenantSlug.trim().toLowerCase() : "";
    const requestedRole = normalizeRole(typeof body.requestedRole === "string" ? body.requestedRole : null);
    const signed = await verifyTenantContext(request.cookies.get(TENANT_CONTEXT_COOKIE)?.value).catch(() => null);
    const tenantSlug = requestedSlug || signed?.slug || null;
    const tenantId = signed && (!requestedSlug || signed.slug === requestedSlug) ? signed.tenantId : null;

    if (!tenantSlug && !tenantId) {
      // Platform administrators are resolved entirely from the main identity
      // directory. No app-user row is created on the main branch.
      const identity = await ensurePlatformSuperAdmin({
        email,
        fullName: session?.user?.name || email,
      });
      if (identity?.roles.includes("super_admin")) {
        return jsonForTenant({ role: "super_admin", userId: identity.user.id }, null, identity.user.id);
      }
      return jsonForTenant({ role: null }, null, null);
    }

    const context = await resolveTenantBranchContext({ tenantSlug, tenantId });
    if (!context) {
      return NextResponse.json({ error: "Tenant unavailable" }, { status: 403 });
    }
    const { tenant, db: branchDb } = context;

    const appUser = await findTenantAppUser(branchDb, email);
    if (!appUser || appUser.tenantId !== tenant.id) {
      return NextResponse.json({ error: "Account does not belong to this tenant" }, { status: 403 });
    }

    const platformIdentity = await loadPlatformIdentityByEmail(email);
    const branchRoles = await loadTenantBranchRoleNames(branchDb, appUser.id);
    const roleNames = Array.from(new Set([...branchRoles, ...(platformIdentity?.roles || [])]));

    const branchTenant = await branchDb.query.tenants.findFirst({
      where: eq(tenants.slug, tenant.slug),
    }).catch(() => null);
    const isPlatformAdmin = Boolean(tenant.adminUserId === appUser.id);
    const isLegacyAdmin =
      requestedRole === "hospital_admin" &&
      !tenant.adminUserId &&
      (normalizeEmail(tenant.contactEmail) === email || !(await tenantHasHospitalAdmin(branchDb, tenant.id)));

    if (isPlatformAdmin || isLegacyAdmin) {
      if (isLegacyAdmin) {
        await platformDb.update(tenants)
          .set({ adminUserId: appUser.id, updatedAt: new Date() })
          .where(eq(tenants.id, tenant.id))
          .catch(() => null);
        if (branchTenant) {
          await branchDb.update(tenants)
            .set({ adminUserId: appUser.id, updatedAt: new Date() })
            .where(eq(tenants.id, tenant.id))
            .catch(() => null);
        }
      }
      await ensureHospitalAdminRole(branchDb, appUser.id, tenant.id);
      roleNames.push("hospital_admin");
    }

    return jsonForTenant(
      { role: pickRole(roleNames), userId: appUser.id },
      tenant,
      appUser.id,
    );
  } catch {
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

async function tenantHasHospitalAdmin(branchDb: any, tenantId: string) {
  const existing = await branchDb
    .select({ userId: userRoles.userId })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .innerJoin(users, eq(userRoles.userId, users.id))
    .where(and(eq(users.tenantId, tenantId), eq(users.isActive, true), eq(roles.name, "hospital_admin")))
    .limit(1)
    .catch(() => []);
  return existing.length > 0;
}

async function ensureHospitalAdminRole(branchDb: any, appUserId: string, tenantId: string) {
  await branchDb.update(users)
    .set({ role: "hospital_admin", isActive: true, updatedAt: new Date() })
    .where(eq(users.id, appUserId))
    .catch(() => null);

  let [adminRole] = await branchDb
    .select()
    .from(roles)
    .where(and(eq(roles.tenantId, tenantId), eq(roles.name, "hospital_admin")))
    .limit(1)
    .catch(() => []);
  if (!adminRole) {
    [adminRole] = await branchDb.insert(roles).values({ tenantId, name: "hospital_admin" }).returning();
  }
  if (!adminRole) return;

  const existing = await branchDb
    .select({ roleId: userRoles.roleId })
    .from(userRoles)
    .where(and(eq(userRoles.userId, appUserId), eq(userRoles.roleId, adminRole.id)))
    .limit(1)
    .catch(() => []);
  if (!existing.length) {
    await branchDb.insert(userRoles).values({ userId: appUserId, roleId: adminRole.id }).catch(() => null);
  }
}
