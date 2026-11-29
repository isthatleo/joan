import { eq } from "drizzle-orm";
import { platformDb } from "@/lib/db";
import { tenantModules } from "@/lib/db/schema";
import {
  getModuleKeyForPath,
  isTenantModuleEnabled,
  normalizeTenantModules,
} from "@/lib/tenant-modules";

/**
 * Optional modules that a role's own portal depends on. Roles absent from this
 * map (hospital_admin, owner, doctor, nurse, receptionist) remain role-gated
 * only, matching the upstream behavior for administrative roles.
 */
export const ROLE_MODULE_GATE: Record<string, string> = {
  guardian: "guardians",
  patient: "patientPortal",
  lab_technician: "lab",
  pharmacist: "pharmacy",
  accountant: "billing",
};

export function requiredModuleForRoles(roles: readonly string[]): string[] {
  return Array.from(
    new Set(
      roles
        .map((role) => ROLE_MODULE_GATE[role.toLowerCase().replace(/[\s-]+/g, "_")])
        .filter((value): value is string => Boolean(value)),
    ),
  );
}

/** Accepts both UI paths and `/api/...` route paths without trusting headers. */
export function moduleKeyForApiPath(pathname: string): string | null {
  const path = String(pathname || "");
  const tenantApi = path.match(/^\/api\/tenant\/[^/]+(\/.*)?$/);
  if (tenantApi) return getModuleKeyForPath(tenantApi[1] || "/");

  if (path.startsWith("/api/guardian")) return "guardians";
  if (path.startsWith("/api/patient")) return "patientPortal";
  if (path.startsWith("/api/lab")) return "lab";
  if (path.startsWith("/api/pharmacy")) return "pharmacy";
  if (path.startsWith("/api/accountant")) return "billing";
  if (path.startsWith("/api/nurse")) return "carePlans";
  if (path.startsWith("/api/telemedicine")) return "telemedicine";

  return getModuleKeyForPath(path);
}

/** Authoritative module rows win; registry metadata is a compatibility fallback. */
export async function loadTenantModuleState(
  tenantId: string,
  fallbackMetadata?: unknown,
): Promise<Record<string, boolean>> {
  const rows = await platformDb
    .select({ moduleKey: tenantModules.moduleKey, isEnabled: tenantModules.isEnabled })
    .from(tenantModules)
    .where(eq(tenantModules.tenantId, tenantId))
    .catch(() => []);
  if (rows.length === 0) return normalizeTenantModules(fallbackMetadata);
  const state: Record<string, boolean> = {};
  for (const row of rows) state[row.moduleKey] = row.isEnabled === true;
  return normalizeTenantModules(state);
}

export async function tenantModuleAccessDenied(input: {
  tenantId: string;
  roles: readonly string[];
  pathname: string;
  metadata?: unknown;
  isSuperAdmin?: boolean;
}): Promise<string | null> {
  if (input.isSuperAdmin === true) return null;

  const modules = await loadTenantModuleState(input.tenantId, input.metadata);
  const required = Array.from(
    new Set([
      ...requiredModuleForRoles(input.roles),
      moduleKeyForApiPath(input.pathname) || "",
    ]),
  ).filter(Boolean);
  const disabled = required.filter((key) => !isTenantModuleEnabled(modules, key));
  return disabled.length > 0 ? `The ${disabled[0]} module is not enabled for this workspace` : null;
}
