import { NextRequest, NextResponse } from "next/server";
import { and, count, eq, ilike, isNull } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db, getTenantDb, platformDb } from "@/lib/db";
import { roles, tenants, userRoles, users } from "@/lib/db/schema";
import { tenantModuleAccessDenied } from "@/lib/tenant-module-gate";

export type TenantAccess = {
  ok: boolean;
  status: number;
  reason?: string;
  tenant?: typeof tenants.$inferSelect;
  user?: typeof users.$inferSelect;
  roles: string[];
  isSuperAdmin: boolean;
  canViewSettings: boolean;
  canEditSettings: boolean;
  canViewAudit: boolean;
  canArchiveTenant: boolean;
  editableSettingsKeys: string[];
};

export type SessionLike = {
  user?: { id?: string | null; email?: string | null; emailVerified?: boolean | null } | null;
} | null | undefined;

type PlatformIdentity = {
  user: typeof users.$inferSelect;
  roles: string[];
};

const SETTINGS_KEYS = ["branding", "modules", "notifications", "preferences"];

export function normalizeEmail(value?: string | null) {
  return String(value || "").trim().toLowerCase();
}

/**
 * A session is only usable for app-user resolution when Better Auth returned a
 * verified session identity. `emailVerified === false` is treated as unverified;
 * an omitted flag is accepted because sessions are established by the auth server.
 */
export function hasVerifiedSession(session: SessionLike) {
  const user = session?.user;
  if (!user?.id || user.emailVerified === false) return false;
  return Boolean(normalizeEmail(user.email));
}

/**
 * Matches the session email against app users using one normalized comparison.
 * Duplicates, deleted accounts, and inactive accounts all fail closed — a read
 * helper must never pick a winner or create a missing app user.
 */
export function findUniqueActiveUserByEmail<
  T extends { email?: string | null; deletedAt?: Date | string | null; isActive?: boolean | null },
>(rows: readonly T[], sessionEmail: string | null | undefined): T | null {
  const email = normalizeEmail(sessionEmail);
  if (!email || !Array.isArray(rows)) return null;

  const matches = rows.filter((row) => normalizeEmail(row.email) === email);
  if (matches.length !== 1) return null;

  const user = matches[0];
  if (user.deletedAt != null || user.isActive === false) return null;
  return user;
}

/**
 * Server-side tenant gate for callers whose `isSuperAdmin` came from an explicit
 * verified platform role check. A `"global"` or `"tenant"` permission string is
 * a scope, not platform authority, and must never be passed as `isSuperAdmin`.
 */
export function canAccessTenantData(
  caller: { isSuperAdmin?: boolean; tenantId?: string | null } | null | undefined,
  targetTenantId?: string | null,
) {
  if (!caller?.isSuperAdmin) {
    if (!caller?.tenantId || !targetTenantId) return false;
    return caller.tenantId === targetTenantId;
  }
  return true;
}

/** Better Auth sessions live on the main branch. */
export async function loadPlatformSession(headers: Headers) {
  return auth.api.getSession({ headers }).catch(() => null as any);
}

/** Platform identity/role rows live on the main branch. */
export async function loadPlatformUsersByEmail(email: string): Promise<Array<typeof users.$inferSelect>> {
  return platformDb.query.users.findMany({
    where: ilike(users.email, normalizeEmail(email)),
  }).catch(() => []);
}

/** App users are tenant-owned and must be read from the active branch. */
export async function loadActiveUsersByEmail(email: string): Promise<Array<typeof users.$inferSelect>> {
  return db.query.users.findMany({
    where: ilike(users.email, normalizeEmail(email)),
  }).catch(() => []);
}

/**
 * Better Auth identity ids and tenant app-user ids are deliberately different.
 * Routes that authorize tenant-owned data must resolve the app user from the
 * verified session email on the active branch, then use that id for roles and
 * permission lookups.
 */
export async function resolveActiveAppUserFromSession(session: SessionLike) {
  if (!hasVerifiedSession(session)) return null;
  const email = normalizeEmail(session?.user?.email);
  return findUniqueActiveUserByEmail(await loadActiveUsersByEmail(email), email);
}

export async function loadPlatformUserRoleNames(userId: string) {
  const assigned = await platformDb
    .select({ name: roles.name })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId))
    .catch(() => []);
  return assigned.map((row) => normalizeRole(row.name)).filter(Boolean);
}

export async function loadActiveUserRoleNames(userId: string) {
  const assigned = await db
    .select({ name: roles.name })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId))
    .catch(() => []);
  return assigned.map((row) => normalizeRole(row.name)).filter(Boolean);
}

/**
 * The platform identity bridge resolves one active main-branch identity by the
 * verified session email. Super-admin authority comes only from this lookup.
 */
export async function loadPlatformIdentityByEmail(email: string): Promise<PlatformIdentity | null> {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;

  const candidates = await platformDb.query.users.findMany({
    where: and(ilike(users.email, normalized), isNull(users.deletedAt)),
  }).catch(() => []);
  const user = findUniqueActiveUserByEmail<(typeof users.$inferSelect)>(candidates, normalized);
  if (!user) return null;

  const roleNames = await loadPlatformUserRoleNames(user.id);
  if (user.role) roleNames.push(normalizeRole(user.role) || "");
  return { user, roles: Array.from(new Set(roleNames.filter(Boolean))) };
}

/** Tenant registry metadata lives on the platform side, not inside a tenant branch. */
export async function loadPlatformTenantBySlug(slug: string) {
  return platformDb.query.tenants.findFirst({
    where: eq(tenants.slug, normalizeEmail(slug).replace(/\s+/g, "-")),
  }).catch(() => null);
}

export async function loadPlatformTenantById(tenantId: string) {
  return platformDb.query.tenants.findFirst({
    where: eq(tenants.id, tenantId),
  }).catch(() => null);
}

export async function loadPlatformTenantAdminUserId(tenantId: string) {
  const tenant = await loadPlatformTenantById(tenantId);
  return tenant?.adminUserId ?? null;
}

/**
 * Explicit branch resolution for handlers that are forced to the platform scope
 * (for example /api/auth) but still need to read tenant-owned app users.
 */
export async function resolveTenantBranchContext(input: {
  tenantSlug?: string | null;
  tenantId?: string | null;
}) {
  const slug = String(input.tenantSlug || "").trim().toLowerCase();
  const tenant = input.tenantId
    ? await loadPlatformTenantById(input.tenantId)
    : slug
      ? await loadPlatformTenantBySlug(slug)
      : null;
  if (!tenant || tenant.isActive === false || tenant.deletedAt) return null;

  const branchDb = await getTenantDb({ tenantId: tenant.id, slug: tenant.slug }).catch(() => null);
  if (!branchDb) return null;
  return { tenant, db: branchDb as any };
}

export async function findTenantAppUser(branchDb: any, email: string): Promise<typeof users.$inferSelect | null> {
  const normalized = normalizeEmail(email);
  if (!normalized || !branchDb?.query?.users?.findMany) return null;
  const candidates: Array<typeof users.$inferSelect> = await branchDb.query.users.findMany({
    where: ilike(users.email, normalized),
  }).catch(() => []);
  return findUniqueActiveUserByEmail<(typeof users.$inferSelect)>(candidates, normalized);
}

export async function loadTenantBranchRoleNames(branchDb: any, userId: string): Promise<string[]> {
  if (!branchDb?.select) return [];
  const assigned: Array<{ name: string | null }> = await branchDb
    .select({ name: roles.name })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId))
    .catch(() => []);
  return assigned.map((row: { name: string | null }) => normalizeRole(row.name)).filter(Boolean);
}

/**
 * Bootstrap path for the very first platform administrator. This writes only
 * platform identity metadata on the main branch; it never creates tenant data.
 */
export async function ensurePlatformSuperAdmin(input: { email: string; fullName?: string | null }) {
  const existing = await loadPlatformIdentityByEmail(input.email);
  if (existing?.roles.includes("super_admin")) return existing;

  const normalized = normalizeEmail(input.email);
  if (!normalized) return null;

  const candidates = await platformDb.query.users.findMany({
    where: and(ilike(users.email, normalized), isNull(users.deletedAt)),
  }).catch(() => []);
  let user = findUniqueActiveUserByEmail<(typeof users.$inferSelect)>(candidates, normalized);
  if (!user) {
    const [created] = await platformDb.insert(users).values({
      email: normalized,
      fullName: input.fullName || normalized,
      isActive: true,
    }).returning().catch(() => []);
    user = created || null;
  }
  if (!user) return null;

  const [{ value: superAdminCount }] = await platformDb
    .select({ value: count() })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(roles.name, "super_admin"))
    .catch(() => [{ value: 1 }]);

  if (Number(superAdminCount || 0) === 0) {
    let [superRole] = await platformDb.select().from(roles).where(eq(roles.name, "super_admin")).limit(1);
    if (!superRole) {
      [superRole] = await platformDb.insert(roles).values({ name: "super_admin" }).returning();
    }
    if (superRole) {
      await platformDb.insert(userRoles).values({ userId: user.id, roleId: superRole.id }).catch(() => null);
    }
  }

  return loadPlatformIdentityByEmail(normalized);
}

export async function getRequestUser(request: NextRequest) {
  return getRequestUserFromHeaders(request.headers);
}

export async function getRequestUserFromHeaders(headers: Headers) {
  const session = await loadPlatformSession(headers);
  if (!hasVerifiedSession(session)) {
    return { session, user: null, roles: [] as string[], isSuperAdmin: false, platformUser: null };
  }

  const email = normalizeEmail(session?.user?.email);
  const [platformIdentity, activeUser] = await Promise.all([
    loadPlatformIdentityByEmail(email),
    findUniqueActiveUserByEmail(await loadActiveUsersByEmail(email), email),
  ]);
  const activeRoles = activeUser ? await loadActiveUserRoleNames(activeUser.id) : [];
  const roles = Array.from(new Set([...activeRoles, ...(platformIdentity?.roles || [])]));

  return {
    session,
    user: activeUser,
    roles,
    isSuperAdmin: Boolean(platformIdentity?.roles.includes("super_admin")),
    platformUser: platformIdentity?.user || null,
  };
}

export async function getTenantAccess(request: NextRequest, rawSlug: string): Promise<TenantAccess> {
  const session = await loadPlatformSession(request.headers);
  if (!hasVerifiedSession(session)) return denied(401, "Unauthorized");

  const email = normalizeEmail(session?.user?.email);
  const [platformIdentity, activeUser] = await Promise.all([
    loadPlatformIdentityByEmail(email),
    findUniqueActiveUserByEmail(await loadActiveUsersByEmail(email), email),
  ]);
  const activeRoles = activeUser ? await loadActiveUserRoleNames(activeUser.id) : [];
  const access = await resolveTenantAccess(rawSlug, activeUser, activeRoles, {
    isSuperAdmin: Boolean(platformIdentity?.roles.includes("super_admin")),
  });
  if (!access.ok || !access.tenant) return access;

  // Authoritative server-side module gate. The signed tenant cookie is routing
  // state only; this check uses the verified Better Auth session and registry.
  const deniedModule = await tenantModuleAccessDenied({
    tenantId: access.tenant.id,
    roles: access.roles,
    pathname: request.nextUrl.pathname,
    metadata: access.tenant.metadata,
    isSuperAdmin: access.isSuperAdmin,
  }).catch(() => null);
  if (deniedModule) return { ...denied(403, deniedModule), tenant: access.tenant };

  return access;
}

export async function resolveTenantAccess(
  rawSlug: string,
  user: typeof users.$inferSelect | null,
  roleNames: string[],
  platform?: { isSuperAdmin?: boolean },
): Promise<TenantAccess> {
  const slug = String(rawSlug || "").trim().toLowerCase();
  const tenant = await loadPlatformTenantBySlug(slug);
  if (!tenant) {
    return denied(404, "Tenant not found");
  }

  if (user && (user.deletedAt != null || user.isActive === false)) {
    return { ...denied(401, "Unauthorized"), tenant };
  }

  const normalizedRoles = roleNames.map(normalizeRole);
  // Platform authority comes only from the explicit platform identity role.
  const isSuperAdmin = platform?.isSuperAdmin === true;
  const sameTenant = Boolean(user && user.tenantId === tenant.id);
  const tenantIsActive = tenant.isActive == null || Boolean(tenant.isActive);
  const isTenantUser = sameTenant && tenantIsActive;
  const isHospitalAdmin = normalizedRoles.includes("hospital_admin") && isTenantUser;
  const canViewSettings = isSuperAdmin || isTenantUser;
  const canEditSettings = isSuperAdmin || isHospitalAdmin;
  const canViewAudit = isSuperAdmin || isHospitalAdmin;
  const canArchiveTenant = isSuperAdmin;

  if (!canViewSettings) {
    return {
      ...denied(403, "You do not have access to this tenant"),
      tenant,
      user: user || undefined,
      roles: normalizedRoles,
      isSuperAdmin,
    };
  }

  return {
    ok: true,
    status: 200,
    tenant,
    user: user || undefined,
    roles: normalizedRoles,
    isSuperAdmin,
    canViewSettings,
    canEditSettings,
    canViewAudit,
    canArchiveTenant,
    editableSettingsKeys: canEditSettings ? SETTINGS_KEYS : [],
  };
}

export function normalizeRole(role: string | null | undefined) {
  return role ? role.toLowerCase().replace(/[\s-]+/g, "_") : "";
}

export function tenantAccessResponse(access: TenantAccess) {
  return NextResponse.json({ error: access.reason || "Forbidden" }, { status: access.status });
}

export function maskTenantSettings<T extends Record<string, any>>(settings: T, access: TenantAccess) {
  const masked: Record<string, any> = { ...settings };
  if (!access.canEditSettings) {
    masked.notifications = { emailEnabled: false, smsEnabled: false, pushEnabled: false };
  }
  masked._access = {
    roles: access.roles,
    canEditSettings: access.canEditSettings,
    canViewAudit: access.canViewAudit,
    canArchiveTenant: access.canArchiveTenant,
    editableSettingsKeys: access.editableSettingsKeys,
    maskedFields: access.canEditSettings ? [] : ["notifications"],
  };
  return masked;
}

function denied(status: number, reason: string): TenantAccess {
  return {
    ok: false,
    status,
    reason,
    roles: [],
    isSuperAdmin: false,
    canViewSettings: false,
    canEditSettings: false,
    canViewAudit: false,
    canArchiveTenant: false,
    editableSettingsKeys: [],
  };
}
