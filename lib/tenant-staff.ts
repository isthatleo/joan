import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { neon } from "@neondatabase/serverless";
import { drizzle as drizzleAuth } from "drizzle-orm/neon-http";
import { and, eq, ilike, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db";
import { departments, roles, tenantSettings, tenants, userRoles, users, userSettings } from "@/lib/db/schema";
import * as authSchema from "@/lib/auth-schema";
import { mergeUserSettings } from "@/lib/user-settings";
import { sendTenantWorkflowEmail } from "@/lib/email/notify";
import { buildTenantLoginUrl as buildTenantDomainLoginUrl } from "@/lib/tenant-routing";
import {
  getRequestUserFromHeaders,
  loadPlatformTenantById,
  loadPlatformUsersByEmail,
  normalizeEmail,
} from "@/lib/api/tenant-access";

// Initialize the auth client lazily so importing pure authorization helpers does
// not require a database URL. The URL is still read from the environment only.
let authDbClient: ReturnType<typeof drizzleAuth<typeof authSchema>> | null = null;
function getAuthDb() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required");
  }
  if (!authDbClient) {
    const authSql = neon(process.env.DATABASE_URL, { fullResults: false });
    authDbClient = drizzleAuth(authSql, { schema: authSchema });
  }
  return authDbClient;
}

export const STAFF_ROLES = [
  "hospital_admin",
  "doctor",
  "nurse",
  "lab_technician",
  "pharmacist",
  "accountant",
  "receptionist",
] as const;

export type StaffRole = typeof STAFF_ROLES[number];

const STAFF_ROLE_SET = new Set<string>(STAFF_ROLES);

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  hospital_admin: "Hospital Admin",
  doctor: "Doctor",
  nurse: "Nurse",
  lab_technician: "Lab Technician",
  pharmacist: "Pharmacist",
  accountant: "Accountant",
  receptionist: "Receptionist",
};

export function normalizeRole(value?: string | null) {
  return String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
}

export function isStaffRole(value?: string | null): value is StaffRole {
  return STAFF_ROLE_SET.has(normalizeRole(value));
}

function hasRole(roleNames: readonly string[] | null | undefined, role: StaffRole | "super_admin") {
  return (roleNames || []).some((name) => normalizeRole(name) === role);
}

/** Super-admin authority must come from an explicit app-user role, never a permission scope. */
export function isExplicitSuperAdmin(roleNames: readonly string[] | null | undefined, baseRole?: string | null) {
  return hasRole(roleNames, "super_admin") || normalizeRole(baseRole) === "super_admin";
}

export type TenantAdminDecision =
  | { ok: true; user: { id: string; tenantId?: string | null } }
  | { ok: false; status: number; error: string };

/**
 * Pure authorization decision used by `requireTenantAdmin`. There is deliberately
 * no null-user bootstrap, contact-email self-promotion, or "no admin yet" staff
 * fallback: a verified session must map to one active app user with an explicit
 * super_admin role or an explicit admin role in the exact requested tenant.
 */
export function authorizeTenantAdmin(input: {
  sessionUser?: { id?: string | null; email?: string | null; emailVerified?: boolean | null } | null;
  appUser: {
    id: string;
    email?: string | null;
    tenantId?: string | null;
    role?: string | null;
    isActive?: boolean | null;
    deletedAt?: Date | string | null;
  } | null;
  roleNames: readonly string[] | null | undefined;
  tenantId: string;
  tenantAdminUserId?: string | null;
}): TenantAdminDecision {
  if (
    !input.sessionUser?.id ||
    !normalizeEmail(input.sessionUser.email) ||
    input.sessionUser.emailVerified === false
  ) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }

  const appUser = input.appUser;
  if (
    !appUser?.id ||
    normalizeEmail(appUser.email) !== normalizeEmail(input.sessionUser.email) ||
    appUser.deletedAt != null ||
    appUser.isActive === false
  ) {
    return { ok: false, status: 403, error: "Forbidden" };
  }

  if (isExplicitSuperAdmin(input.roleNames, appUser.role)) {
    return { ok: true, user: appUser };
  }

  const isTenantScopedUser = Boolean(input.tenantId && appUser.tenantId === input.tenantId);
  const isDesignatedAdmin = Boolean(
    isTenantScopedUser && input.tenantAdminUserId && input.tenantAdminUserId === appUser.id
  );
  const isHospitalAdmin =
    isTenantScopedUser && (hasRole(input.roleNames, "hospital_admin") || normalizeRole(appUser.role) === "hospital_admin");

  if (isHospitalAdmin || isDesignatedAdmin) {
    return { ok: true, user: appUser };
  }

  return { ok: false, status: 403, error: "Hospital admin access required" };
}

export function generateTemporaryPassword() {
  return `Joa-${crypto.randomBytes(5).toString("base64url")}1!`;
}

export type StaffIdSettings = {
  enabled: boolean;
  prefix: string;
  separator: string;
  includeYear: boolean;
  padding: number;
  nextNumber: number;
  codeType: "qr" | "barcode";
  cardTheme: "clinical" | "minimal" | "executive";
  customPatternEnabled: boolean;
  customPattern: string;
};

export const DEFAULT_STAFF_ID_SETTINGS: StaffIdSettings = {
  enabled: true,
  prefix: "EMP",
  separator: "-",
  includeYear: true,
  padding: 4,
  nextNumber: 1,
  codeType: "qr",
  cardTheme: "clinical",
  customPatternEnabled: false,
  customPattern: "EMP-{YYYY}-{SEQ}",
};

function normalizeStaffIdSettings(value?: any): StaffIdSettings {
  const raw = value && typeof value === "object" ? value : {};
  return {
    enabled: raw.enabled !== false,
    prefix: String(raw.prefix || DEFAULT_STAFF_ID_SETTINGS.prefix).trim().toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 16).replace(/^-+|-+$/g, "") || DEFAULT_STAFF_ID_SETTINGS.prefix,
    separator: ["-", "/", "."].includes(raw.separator) ? raw.separator : DEFAULT_STAFF_ID_SETTINGS.separator,
    includeYear: raw.includeYear !== false,
    padding: Math.min(8, Math.max(2, Number(raw.padding || DEFAULT_STAFF_ID_SETTINGS.padding))),
    nextNumber: Math.max(1, Number(raw.nextNumber || DEFAULT_STAFF_ID_SETTINGS.nextNumber)),
    codeType: raw.codeType === "barcode" ? "barcode" : "qr",
    cardTheme: ["clinical", "minimal", "executive"].includes(raw.cardTheme) ? raw.cardTheme : "clinical",
    customPatternEnabled: Boolean(raw.customPatternEnabled),
    customPattern: String(raw.customPattern || DEFAULT_STAFF_ID_SETTINGS.customPattern).trim().toUpperCase().replace(/[^A-Z0-9{}:_-]/g, "").slice(0, 80) || DEFAULT_STAFF_ID_SETTINGS.customPattern,
  };
}

export async function getStaffIdSettings(tenantId: string) {
  const row = await db.query.tenantSettings.findFirst({
    where: and(eq(tenantSettings.tenantId, tenantId), eq(tenantSettings.key, "branding")),
  }).catch(() => null);
  const value = row?.value && typeof row.value === "object" ? row.value as Record<string, any> : {};
  return normalizeStaffIdSettings(value.employeeIds);
}

async function updateStaffIdNextNumber(tenantId: string, settings: StaffIdSettings, nextNumber: number) {
  const existing = await db.query.tenantSettings.findFirst({
    where: and(eq(tenantSettings.tenantId, tenantId), eq(tenantSettings.key, "branding")),
  }).catch(() => null);
  const current = existing?.value && typeof existing.value === "object" ? existing.value as Record<string, any> : {};
  const value = {
    ...current,
    employeeIds: normalizeStaffIdSettings({ ...(current.employeeIds || {}), ...settings, nextNumber }),
  };

  if (existing) {
    await db.update(tenantSettings).set({ value, updatedAt: new Date() }).where(eq(tenantSettings.id, existing.id));
  } else {
    await db.insert(tenantSettings).values({ tenantId, key: "branding", value });
  }
}

function buildEmployeeId(settings: StaffIdSettings, sequence: number) {
  if (settings.customPatternEnabled && settings.customPattern) {
    const alpha = (length: number) => Array.from({ length }, () => String.fromCharCode(65 + crypto.randomInt(0, 26))).join("");
    const rand = (length: number) => Array.from({ length }, () => crypto.randomInt(0, 10)).join("");
    return settings.customPattern
      .replace(/\{YYYY\}/g, String(new Date().getFullYear()))
      .replace(/\{YY\}/g, String(new Date().getFullYear()).slice(-2))
      .replace(/\{SEQ\}/g, String(sequence).padStart(settings.padding, "0"))
      .replace(/\{RAND(\d+)\}/g, (_, size) => rand(Math.min(12, Math.max(1, Number(size || 4)))))
      .replace(/\{ALPHA(\d+)\}/g, (_, size) => alpha(Math.min(12, Math.max(1, Number(size || 2)))))
      .replace(/\{PREFIX\}/g, settings.prefix);
  }
  const parts = [settings.prefix];
  if (settings.includeYear) parts.push(String(new Date().getFullYear()));
  parts.push(String(sequence).padStart(settings.padding, "0"));
  return parts.join(settings.separator);
}

async function resolveEmployeeId(tenantId: string, requested?: string | null) {
  const manual = String(requested || "").trim();
  const staff = await getStaffRows(tenantId);
  const existingIds = new Set(staff.map((member) => String(member.employeeId || "").toLowerCase()).filter(Boolean));
  if (manual) {
    if (existingIds.has(manual.toLowerCase())) {
      throw new Error("Employee ID already exists for this tenant. Use a unique ID or leave it blank for auto-generation.");
    }
    return manual;
  }

  const settings = await getStaffIdSettings(tenantId);
  if (!settings.enabled) return "";

  let sequence = settings.nextNumber;
  let employeeId = buildEmployeeId(settings, sequence);
  while (existingIds.has(employeeId.toLowerCase())) {
    sequence += 1;
    employeeId = buildEmployeeId(settings, sequence);
  }
  await updateStaffIdNextNumber(tenantId, settings, sequence + 1);
  return employeeId;
}

export function buildTenantLoginUrl(slug: string, role?: StaffRole) {
  return buildTenantDomainLoginUrl(slug, { role });
}

export async function requireTenantAdmin(headers: Headers, tenantId: string) {
  // Platform identity/roles are resolved through the shared helper so they can
  // be redirected to main when `lib/db` becomes tenant-aware.
  const { session, user: appUser, roles: roleNames } = await getRequestUserFromHeaders(headers);
  if (!session?.user?.id) {
    return { ok: false as const, status: 401, error: "Unauthorized" };
  }
  if (!appUser) {
    return { ok: false as const, status: 403, error: "Forbidden" };
  }

  const tenant = await loadPlatformTenantById(tenantId);
  if (!tenant) {
    return { ok: false as const, status: 404, error: "Tenant not found" };
  }

  const decision = authorizeTenantAdmin({
    sessionUser: session.user,
    appUser,
    roleNames,
    tenantId,
    tenantAdminUserId: tenant.adminUserId,
  });
  if (!decision.ok) {
    return { ok: false as const, status: decision.status, error: decision.error };
  }

  return { ok: true as const, user: appUser, session };
}

export async function requireLabTechnicianOrAdmin(headers: Headers, tenantId: string) {
  const { session, user: appUser, roles: roleNames } = await getRequestUserFromHeaders(headers);
  if (!session?.user?.id) {
    return { ok: false as const, status: 401, error: "Unauthorized" };
  }

  const isSuperAdmin = appUser ? isExplicitSuperAdmin(roleNames, appUser.role) : false;
  const isTenantScopedUser = Boolean(appUser && tenantId && appUser.tenantId === tenantId);
  const hasRoleAccess =
    hasRole(roleNames, "hospital_admin") ||
    hasRole(roleNames, "lab_technician") ||
    normalizeRole(appUser?.role) === "hospital_admin" ||
    normalizeRole(appUser?.role) === "lab_technician";

  if (!appUser || !(isSuperAdmin || (isTenantScopedUser && hasRoleAccess))) {
    return { ok: false as const, status: 403, error: "Lab technician or hospital admin access required" };
  }

  return { ok: true as const, user: appUser, session };
}

export async function requirePharmacistOrAdmin(headers: Headers, tenantId: string) {
  const { session, user: appUser, roles: roleNames } = await getRequestUserFromHeaders(headers);
  if (!session?.user?.id) {
    return { ok: false as const, status: 401, error: "Unauthorized" };
  }

  const isSuperAdmin = appUser ? isExplicitSuperAdmin(roleNames, appUser.role) : false;
  const isTenantScopedUser = Boolean(appUser && tenantId && appUser.tenantId === tenantId);
  const hasRoleAccess =
    hasRole(roleNames, "hospital_admin") ||
    hasRole(roleNames, "pharmacist") ||
    normalizeRole(appUser?.role) === "hospital_admin" ||
    normalizeRole(appUser?.role) === "pharmacist";

  if (!appUser || !(isSuperAdmin || (isTenantScopedUser && hasRoleAccess))) {
    return { ok: false as const, status: 403, error: "Pharmacist or hospital admin access required" };
  }

  return { ok: true as const, user: appUser, session };
}

export async function ensureRole(tenantId: string, roleName: StaffRole) {
  const normalized = normalizeRole(roleName) as StaffRole;
  let role = await db.query.roles.findFirst({
    where: and(eq(roles.tenantId, tenantId), eq(roles.name, normalized)),
  });

  if (!role) {
    [role] = await db.insert(roles).values({ tenantId, name: normalized }).returning();
  }

  return role;
}

export async function setStaffRole(userId: string, tenantId: string, roleName: StaffRole) {
  const staffRoles = await db.query.roles.findMany({
    where: and(eq(roles.tenantId, tenantId), inArray(roles.name, [...STAFF_ROLES])),
  });
  const staffRoleIds = staffRoles.map((role) => role.id);

  if (staffRoleIds.length) {
    await db.delete(userRoles).where(and(eq(userRoles.userId, userId), inArray(userRoles.roleId, staffRoleIds))).catch(() => null);
  }

  const role = await ensureRole(tenantId, roleName);
  const existing = await db.query.userRoles.findFirst({
    where: and(eq(userRoles.userId, userId), eq(userRoles.roleId, role.id)),
  });

  if (!existing) {
    await db.insert(userRoles).values({ userId, roleId: role.id });
  }
}

export async function upsertForcePasswordSettings(userId: string, forcePasswordChange: boolean, extra?: Record<string, unknown>) {
  const current = await db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) });
  const currentRaw = (current?.settings && typeof current.settings === "object" ? current.settings : {}) as Record<string, any>;
  const merged = mergeUserSettings({
    ...currentRaw,
    security: {
      ...(currentRaw.security || {}),
      forcePasswordChange,
      passwordLastChanged: forcePasswordChange ? "" : new Date().toISOString(),
      failedLoginAttempts: 0,
      lockoutUntil: "",
    },
  });

  const settings = {
    ...currentRaw,
    ...extra,
    ...merged,
  };

  await db
    .insert(userSettings)
    .values({ userId, settings, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { settings, updatedAt: new Date() },
    });

  return settings;
}

export async function upsertCredentialAuthUser(input: {
  appUserId: string;
  email: string;
  fullName: string;
  passwordHash: string;
  emailVerified?: boolean;
}) {
  const authDb = getAuthDb();
  const existingAuthUser = await authDb.query.user.findFirst({
    where: ilike(authSchema.user.email, input.email),
  });
  const authUserId = existingAuthUser?.id || crypto.randomUUID();
  const now = new Date();

  if (!existingAuthUser) {
    await authDb.insert(authSchema.user).values({
      id: authUserId,
      name: input.fullName || input.email,
      email: input.email,
      emailVerified: input.emailVerified ?? true,
      image: null,
      createdAt: now,
      updatedAt: now,
    });
  } else {
    await authDb
      .update(authSchema.user)
      .set({ name: input.fullName || existingAuthUser.name || input.email, updatedAt: now })
      .where(eq(authSchema.user.id, authUserId));
  }

  const credential = await authDb.query.account.findFirst({
    where: and(eq(authSchema.account.userId, authUserId), eq(authSchema.account.providerId, "credential")),
  });

  if (!credential) {
    await authDb.insert(authSchema.account).values({
      id: crypto.randomUUID(),
      accountId: authUserId,
      providerId: "credential",
      userId: authUserId,
      password: input.passwordHash,
      createdAt: now,
      updatedAt: now,
    });
  } else {
    await authDb
      .update(authSchema.account)
      .set({ password: input.passwordHash, updatedAt: now })
      .where(eq(authSchema.account.id, credential.id));
  }

  return authUserId;
}

export async function getStaffRows(tenantId: string) {
  const rows = await db
    .select({
      id: users.id,
      email: users.email,
      fullName: users.fullName,
      phone: users.phone,
      address: users.address,
      bio: users.bio,
      avatar: users.avatar,
      baseRole: users.role,
      isActive: users.isActive,
      createdAt: users.createdAt,
      updatedAt: users.updatedAt,
      linkedRole: roles.name,
      settings: userSettings.settings,
    })
    .from(users)
    .leftJoin(userRoles, eq(userRoles.userId, users.id))
    .leftJoin(roles, eq(roles.id, userRoles.roleId))
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(and(eq(users.tenantId, tenantId), isNull(users.deletedAt)))
    .orderBy(users.fullName, users.email);

  const rolesByUserId = new Map<string, string[]>();
  for (const row of rows) {
    const role = normalizeRole(row.linkedRole);
    if (!role) continue;
    rolesByUserId.set(row.id, [...(rolesByUserId.get(row.id) || []), role]);
  }

  const staffById = new Map<string, typeof rows[number]>();
  for (const row of rows) {
    const assignedRoles = rolesByUserId.get(row.id) || [];
    const effectiveRole = assignedRoles.find(isStaffRole) || (!assignedRoles.length && isStaffRole(row.baseRole) ? normalizeRole(row.baseRole) : "");
    if (!isStaffRole(effectiveRole)) continue;
    if (!staffById.has(row.id) || normalizeRole(row.linkedRole) === effectiveRole) {
      staffById.set(row.id, row);
    }
  }

  const departmentRows = await db.query.departments.findMany({
    where: eq(departments.tenantId, tenantId),
    columns: { id: true, name: true },
  }).catch(() => []);
  const departmentNames = new Set(departmentRows.map((department) => department.name).filter(Boolean));

  return Array.from(staffById.values()).map((row) => {
    const assignedRoles = rolesByUserId.get(row.id) || [];
    const role = (assignedRoles.find(isStaffRole) || normalizeRole(row.baseRole)) as StaffRole;
    const settings = (row.settings && typeof row.settings === "object" ? row.settings : {}) as Record<string, any>;
    const staffProfile = settings.staffProfile || {};
    const departmentId = String(staffProfile.departmentId || "");
    const matchedDepartment = departmentId ? departmentRows.find((departmentRow) => departmentRow.id === departmentId) : null;
    const department = String(staffProfile.department || matchedDepartment?.name || row.bio || STAFF_ROLE_LABELS[role] || "General");

    return {
      id: row.id,
      email: row.email,
      fullName: row.fullName || row.email,
      phone: row.phone || "",
      address: row.address || "",
      avatar: row.avatar || null,
      role,
      roleLabel: STAFF_ROLE_LABELS[role] || role.replace(/_/g, " "),
      roles: assignedRoles,
      departmentId,
      department,
      departmentKnown: Boolean(matchedDepartment) || departmentNames.has(department),
      title: staffProfile.title || STAFF_ROLE_LABELS[role] || "Staff",
      employeeId: staffProfile.employeeId || "",
      licenseNumber: staffProfile.licenseNumber || "",
      startDate: staffProfile.startDate || "",
      emergencyContact: staffProfile.emergencyContact || "",
      isActive: Boolean(row.isActive),
      forcePasswordChange: Boolean(settings.security?.forcePasswordChange),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  });
}

/**
 * Reuse guard for an existing app user with the same normalized email. A null
 * tenantId is not a wildcard: it must never be silently reassigned into a tenant.
 * `allowCrossTenantReuse` is a trusted server-side override, only for an explicit
 * super-admin action — never pass a client-supplied value here.
 */
export function canReuseStaffEmailForTenant(
  existing: {
    tenantId?: string | null;
    isActive?: boolean | null;
    deletedAt?: Date | string | null;
  } | null | undefined,
  tenantId: string,
  allowCrossTenantReuse = false,
) {
  if (!existing) return true;
  if (!tenantId) return false;
  if (existing.deletedAt != null || existing.isActive === false) return allowCrossTenantReuse === true;
  if (existing.tenantId === tenantId) return true;
  return allowCrossTenantReuse === true;
}

export async function createStaffMember(input: {
  tenantId: string;
  tenantSlug: string;
  email: string;
  fullName: string;
  phone?: string | null;
  address?: string | null;
  role: StaffRole;
  departmentId?: string | null;
  department?: string | null;
  title?: string | null;
  employeeId?: string | null;
  licenseNumber?: string | null;
  startDate?: string | null;
  emergencyContact?: string | null;
  allowCrossTenantReuse?: boolean;
}) {
  const email = input.email.trim().toLowerCase();
  // Platform identity lookup: routed through the redirectable helper so a
  // tenant-aware `lib/db` can read main instead of the current tenant branch.
  const existingCandidates = await loadPlatformUsersByEmail(email);
  if (existingCandidates.length > 1) {
    throw new Error("This email matches more than one platform user.");
  }
  const existingAnyTenant = existingCandidates[0] || null;

  if (!canReuseStaffEmailForTenant(existingAnyTenant, input.tenantId, input.allowCrossTenantReuse)) {
    throw new Error("This email is already assigned to another tenant.");
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await bcrypt.hash(temporaryPassword, 12);
  const now = new Date();
  let departmentName = input.department || "";
  const employeeId = await resolveEmployeeId(input.tenantId, input.employeeId);
  if (input.departmentId) {
    const department = await db.query.departments.findFirst({
      where: and(eq(departments.id, input.departmentId), eq(departments.tenantId, input.tenantId), isNull(departments.deletedAt)),
      columns: { id: true, name: true },
    });
    if (!department) {
      throw new Error("Selected department was not found for this tenant.");
    }
    departmentName = department.name || departmentName;
  }

  let appUser = existingAnyTenant || null;
  if (!appUser) {
    const [created] = await db
      .insert(users)
      .values({
        tenantId: input.tenantId,
        email,
        fullName: input.fullName,
        phone: input.phone || null,
        address: input.address || null,
        bio: departmentName || null,
        role: input.role,
        isActive: true,
        passwordHash,
      })
      .returning();
    appUser = created;
  } else {
    const [updated] = await db
      .update(users)
      .set({
        tenantId: input.tenantId,
        fullName: input.fullName,
        phone: input.phone || null,
        address: input.address || null,
        bio: departmentName || null,
        role: input.role,
        isActive: true,
        passwordHash,
        updatedAt: now,
      })
      .where(eq(users.id, appUser.id))
      .returning();
    appUser = updated;
  }

  await setStaffRole(appUser.id, input.tenantId, input.role);
  await upsertForcePasswordSettings(appUser.id, true, {
    staffProfile: {
      departmentId: input.departmentId || "",
      department: departmentName,
      title: input.title || STAFF_ROLE_LABELS[input.role],
      employeeId,
      licenseNumber: input.licenseNumber || "",
      startDate: input.startDate || "",
      emergencyContact: input.emergencyContact || "",
      provisionedAt: now.toISOString(),
    },
  });
  await upsertCredentialAuthUser({
    appUserId: appUser.id,
    email,
    fullName: input.fullName,
    passwordHash,
    emailVerified: true,
  });

  // Account notice only: credentials stay in the authenticated UI and are
  // never written into an email body or subject.
  await sendTenantWorkflowEmail({
    tenantId: input.tenantId,
    slug: input.tenantSlug,
    to: { email, name: input.fullName, userId: appUser.id },
    event: "tenant.user.added",
    data: { role: input.role, addedBy: "workspace administrator" },
  }).catch(() => null);

  return {
    staff: appUser,
    employeeId,
    temporaryPassword,
    loginUrl: buildTenantLoginUrl(input.tenantSlug, input.role),
  };
}
