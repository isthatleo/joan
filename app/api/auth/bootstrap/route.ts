import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { platformDb } from "@/lib/db";
import { roles, tenantSettings, tenants, userRoles, users, userSettings } from "@/lib/db/schema";
import { mergeUserSettings } from "@/lib/user-settings";
import { normalizeTenantPreferences } from "@/lib/tenant-preferences";
import { emitWorkspaceActivated } from "@/lib/email/resend-automation";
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

export const dynamic = "force-dynamic";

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

async function resolveTenantPreferences(branchDb: any, tenantId?: string | null) {
  if (!tenantId) return null;
  const row = await branchDb.query.tenantSettings.findFirst({
    where: and(eq(tenantSettings.tenantId, tenantId), eq(tenantSettings.key, "preferences")),
  }).catch(() => null);
  return normalizeTenantPreferences((row?.value as Record<string, any> | undefined) || null);
}

function applyTenantDefaultsToUserSettings(rawSettings: Record<string, any>, tenantPreferences: ReturnType<typeof normalizeTenantPreferences> | null) {
  if (!tenantPreferences) return rawSettings;

  const appearance = rawSettings.appearance ?? {};
  const workflow = rawSettings.workflow ?? {};
  const languageSource = appearance.languageSource === "user" ? "user" : "tenant";

  return {
    ...rawSettings,
    appearance: {
      ...appearance,
      language: languageSource === "user" ? appearance.language : tenantPreferences.language,
      languageSource,
      timezone: tenantPreferences.timezone,
      timeFormat: tenantPreferences.timeFormat,
      calendarStart: String(tenantPreferences.weekStartDay || "Monday").toLowerCase(),
      highContrast: tenantPreferences.highContrast,
    },
    workflow: {
      ...workflow,
      autoSaveDrafts: tenantPreferences.autoSaveForms,
      compactTables: tenantPreferences.compactMode,
    },
  };
}

async function jsonForTenant(payload: unknown, tenant: { id: string; slug: string } | null, userId?: string | null) {
  const response = NextResponse.json(payload);
  if (tenant) {
    const value = await signTenantContext({
      tenantId: tenant.id,
      slug: tenant.slug,
      userId: userId || null,
    }).catch(() => null);
    if (value) {
      response.cookies.set({ name: TENANT_CONTEXT_COOKIE, value, ...tenantContextCookieOptions() });
    }
  }
  return response;
}

export async function POST(request: NextRequest) {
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
    // Platform identity only: never materialize app-user data on the main branch.
    const identity = await ensurePlatformSuperAdmin({ email, fullName: session?.user?.name || email });
    const role = identity?.roles.includes("super_admin") ? "super_admin" : null;
    return jsonForTenant({
      role,
      tenantId: null,
      userId: identity?.user.id || null,
      user: identity ? {
        id: identity.user.id,
        email: identity.user.email,
        fullName: identity.user.fullName || session?.user?.name || identity.user.email,
        role,
        tenantId: null,
        hospitalId: null,
        avatar: null,
      } : null,
      settings: mergeUserSettings({}),
    }, null, identity?.user.id || null);
  }

  const context = await resolveTenantBranchContext({ tenantSlug, tenantId });
  if (!context) {
    return NextResponse.json({ error: "Tenant unavailable" }, { status: 403 });
  }
  const { tenant, db: branchDb } = context;

  let appUser = await findTenantAppUser(branchDb, email);
  if (!appUser || appUser.tenantId !== tenant.id) {
    return NextResponse.json({ error: "Account does not belong to this tenant" }, { status: 403 });
  }

  const platformIdentity = await loadPlatformIdentityByEmail(email);
  const branchRoles = await loadTenantBranchRoleNames(branchDb, appUser.id);
  const roleNames = Array.from(new Set([...branchRoles, ...(platformIdentity?.roles || [])]));

  const branchTenant = await branchDb.query.tenants.findFirst({
    where: eq(tenants.slug, tenant.slug),
  }).catch(() => null);
  const isPlatformAdmin = tenant.adminUserId === appUser.id;
  const isLegacyTenantAdmin =
    requestedRole === "hospital_admin" &&
    !tenant.adminUserId &&
    !(await tenantHasHospitalAdmin(branchDb, tenant.id));

  if (isPlatformAdmin || isLegacyTenantAdmin) {
    if (isLegacyTenantAdmin) {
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
    appUser = { ...appUser, role: "hospital_admin" };
  }

  const [settingsRecord, tenantPreferences] = await Promise.all([
    branchDb.query.userSettings.findFirst({ where: eq(userSettings.userId, appUser.id) }).catch(() => null),
    resolveTenantPreferences(branchDb, appUser.tenantId),
  ]);
  const settings = mergeUserSettings(
    applyTenantDefaultsToUserSettings((settingsRecord?.settings as Record<string, any>) || {}, tenantPreferences),
  );
  const role = pickRole(roleNames) || normalizeRole(appUser.role);

  // A verified hospital-admin bootstrap is the activation signal the onboarding
  // automation waits for. It is advisory and never affects the auth response.
  if ((role === "hospital_admin" || role === "admin") && email) {
    void emitWorkspaceActivated({
      email,
      tenant: { slug: tenant.slug, name: tenant.name },
    }).catch(() => undefined);
  }

  return jsonForTenant({
    role,
    tenantId: appUser.tenantId,
    userId: appUser.id,
    user: {
      id: appUser.id,
      email: appUser.email,
      fullName: appUser.fullName || session?.user?.name || appUser.email,
      role,
      tenantId: appUser.tenantId,
      hospitalId: appUser.tenantId,
      avatar: appUser.avatar || null,
    },
    settings,
  }, tenant, appUser.id);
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
