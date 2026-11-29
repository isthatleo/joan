import { db } from "@/lib/db";
import { userRoles, rolePermissions, userOverrides, permissions } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export type Scope = "own" | "department" | "tenant" | "global";

export type PermissionContext = {
  // Must be a server-verified fact (e.g. a membership or ownership row fetched
  // from the database), never a raw id supplied by the request.
  isOwner?: boolean;
  departmentId?: string;
  tenantId?: string;
};

/**
 * Role/user permission metadata is platform identity data. These helpers are the
 * single redirect point for the future tenant-aware `lib/db` refactor: they keep
 * using `@/lib/db` today and never read or construct a database URL directly.
 */
export async function loadPlatformRolePermissions(userId: string) {
  return db
    .select()
    .from(userRoles)
    .innerJoin(rolePermissions, eq(userRoles.roleId, rolePermissions.roleId))
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(eq(userRoles.userId, userId));
}

export async function loadPlatformPermissionOverrides(userId: string) {
  return db
    .select()
    .from(userOverrides)
    .innerJoin(permissions, eq(userOverrides.permissionId, permissions.id))
    .where(eq(userOverrides.userId, userId));
}

export async function resolvePermissions(userId: string) {
  const roles = await loadPlatformRolePermissions(userId);

  const permissionsMap = new Map<string, string>();

  for (const r of roles) {
    permissionsMap.set(r.permissions.key, r.role_permissions.scope || "tenant");
  }

  // Apply user overrides
  const overrides = await loadPlatformPermissionOverrides(userId);

  for (const o of overrides) {
    if (o.user_overrides.allowed) {
      permissionsMap.set(o.permissions.key, "global");
    } else {
      permissionsMap.delete(o.permissions.key);
    }
  }

  return permissionsMap;
}

/**
 * Backward-compatible permission check for existing callers. It intentionally
 * keeps the old behavior where `"tenant"` and `"global"` scopes pass without a
 * tenant check. Use `canWithTenant` for any tenant-owned resource so a stale or
 * unverified permission map cannot cross a tenant boundary.
 */
export function can(
  permissions: Map<string, string>,
  required: string,
  context?: PermissionContext
) {
  const scope = permissions.get(required);
  if (!scope) return false;

  switch (scope) {
    case "global":
      return true;
    case "tenant":
      return true;
    case "department":
      return context?.departmentId !== undefined;
    case "own":
      return context?.isOwner === true;
    default:
      return false;
  }
}

/**
 * Tenant seeding uses plural resource keys (`patients.read`) while older routes
 * used singular keys (`patient.read`). Check both without weakening scopes.
 */
export function canAny(
  permissions: Map<string, string>,
  required: readonly string[],
  context?: PermissionContext
) {
  return required.some((key) => can(permissions, key, context));
}

/**
 * Stricter, tenant-aware check. `context.tenantId` must be the tenant id already
 * verified by the server for this request — do not pass a query/body value. A
 * `"tenant"`-scoped permission only passes when it matches that verified tenant.
 * `"global"` is an explicit permission override and grants this permission only;
 * it is not a platform super-admin role. An empty `tenantId` always fails.
 */
export function canWithTenant(
  permissions: Map<string, string>,
  required: string,
  tenantId: string,
  context?: PermissionContext
) {
  const scope = permissions.get(required);
  if (!scope || !tenantId) return false;

  if (scope === "global") return true;
  if (context?.tenantId !== tenantId) return false;

  switch (scope) {
    case "tenant":
      return true;
    case "department":
      return context.departmentId !== undefined;
    case "own":
      return context.isOwner === true;
    default:
      return false;
  }
}
