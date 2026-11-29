import test from "node:test";
import assert from "node:assert/strict";
import * as nodeModule from "node:module";

// Exercise only pure helpers. Stub the DB/auth modules before importing the
// route modules so no connection URL is required or constructed by the tests.
const registerHooks = (nodeModule as any).registerHooks;
registerHooks({
  resolve(specifier: string, context: any, nextResolve: any) {
    if (specifier === "@/lib/db") return { url: "tenant-isolation:db", shortCircuit: true };
    if (specifier === "@/lib/auth") return { url: "tenant-isolation:auth", shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url: string, context: any, nextLoad: any) {
    if (url === "tenant-isolation:db") {
      return { format: "module", source: "export const db = {}; export const platformDb = {};", shortCircuit: true };
    }
    if (url === "tenant-isolation:auth") {
      return {
        format: "module",
        source: "export const auth = { api: { getSession: async () => null } };",
        shortCircuit: true,
      };
    }
    return nextLoad(url, context);
  },
});

const modules = Promise.all([
  import("@/lib/auth"),
  import("@/lib/auth/config"),
  import("@/lib/auth/permission-engine"),
  import("@/lib/api/tenant-access"),
  import("@/lib/tenant-staff"),
  import("@/lib/tenant-plan-usage"),
  import("@/lib/tenant-storage-usage"),
  import("@/app/api/users/route"),
  import("@/app/api/roles/route"),
  import("@/app/api/staff/route"),
  import("@/app/api/patients/route"),
  import("@/app/api/appointments/route"),
  import("@/app/api/audit-logs/route"),
  import("@/app/api/tenant/[slug]/accountant/analytics/financial/export/route"),
]).then(([
  auth,
  authConfig,
  permissionEngine,
  tenantAccess,
  tenantStaff,
  tenantPlanUsage,
  tenantStorageUsage,
  usersRoute,
  rolesRoute,
  staffRoute,
  patientsRoute,
  appointmentsRoute,
  auditRoute,
  exportRoute,
]) => ({
  auth,
  authConfig,
  permissionEngine,
  tenantAccess,
  tenantStaff,
  tenantPlanUsage,
  tenantStorageUsage,
  usersRoute,
  rolesRoute,
  staffRoute,
  patientsRoute,
  appointmentsRoute,
  auditRoute,
  exportRoute,
}));

test("legacy auth config uses the canonical platform auth session API", async () => {
  const { authConfig } = await modules;
  assert.equal(typeof authConfig.auth.api.getSession, "function");
  assert.equal(await authConfig.auth.api.getSession({ headers: new Headers() }), null);
});

test("tenant-scoped permissions require a verified matching tenant while can() stays compatible", async () => {
  const { permissionEngine, tenantStaff } = await modules;
  const permissions = new Map<string, string>([
    ["patient.read", "tenant"],
    ["admin.manage", "global"],
    ["billing.read", "department"],
    ["profile.read", "own"],
  ]);

  // Existing callers keep the old behavior.
  assert.equal(permissionEngine.can(permissions, "patient.read"), true);
  assert.equal(permissionEngine.canAny(new Map([["patients.read", "tenant"]]), ["patient.read", "patients.read"]), true);
  assert.equal(permissionEngine.canAny(new Map([["patients.read", "tenant"]]), ["patient.read"]), false);

  assert.equal(permissionEngine.canWithTenant(permissions, "patient.read", "tenant-a", { tenantId: "tenant-a" }), true);
  assert.equal(permissionEngine.canWithTenant(permissions, "patient.read", "tenant-a", { tenantId: "tenant-b" }), false);
  assert.equal(permissionEngine.canWithTenant(permissions, "patient.read", "tenant-a"), false);

  // An explicit global permission grants that permission, not platform authority.
  assert.equal(permissionEngine.canWithTenant(permissions, "admin.manage", "tenant-a", { tenantId: "tenant-b" }), true);
  assert.equal(tenantStaff.isExplicitSuperAdmin(["global", "tenant"], ""), false);
  assert.equal(tenantStaff.isExplicitSuperAdmin(["super_admin"], ""), true);
});

test("session email resolves to exactly one active app user and fails closed", async () => {
  const { tenantAccess } = await modules;
  const active = { id: "user-1", email: "Admin@Example.com", isActive: true, deletedAt: null };

  assert.equal(tenantAccess.findUniqueActiveUserByEmail([active], "admin@example.com"), active);
  assert.equal(tenantAccess.findUniqueActiveUserByEmail([active, { ...active, id: "user-2" }], "admin@example.com"), null);
  assert.equal(tenantAccess.findUniqueActiveUserByEmail([{ ...active, isActive: false }], "admin@example.com"), null);
  assert.equal(tenantAccess.findUniqueActiveUserByEmail([{ ...active, deletedAt: new Date() }], "admin@example.com"), null);
  assert.equal(tenantAccess.findUniqueActiveUserByEmail([], "admin@example.com"), null);
});

test("requireTenantAdmin has no null-user, contact-email, or cross-tenant fallbacks", async () => {
  const { tenantStaff } = await modules;
  const sessionUser = { id: "auth-1", email: "admin@example.com", emailVerified: true };
  const appUser = {
    id: "app-1",
    email: "admin@example.com",
    tenantId: "tenant-a",
    role: "hospital_admin",
    isActive: true,
    deletedAt: null,
  };
  const tenantId = "tenant-a";

  assert.equal(tenantStaff.authorizeTenantAdmin({ sessionUser, appUser, roleNames: ["hospital_admin"], tenantId }).ok, true);
  assert.equal(tenantStaff.authorizeTenantAdmin({ sessionUser, appUser: null, roleNames: ["hospital_admin"], tenantId }).ok, false);
  assert.equal(tenantStaff.authorizeTenantAdmin({
    sessionUser: { ...sessionUser, email: "contact@example.com" },
    appUser,
    roleNames: ["hospital_admin"],
    tenantId,
  }).ok, false);
  assert.equal(tenantStaff.authorizeTenantAdmin({
    sessionUser,
    appUser: { ...appUser, tenantId: "tenant-b" },
    roleNames: ["hospital_admin"],
    tenantId,
  }).ok, false);
  assert.equal(tenantStaff.authorizeTenantAdmin({
    sessionUser,
    appUser: { ...appUser, role: "nurse", tenantId: null },
    roleNames: ["nurse"],
    tenantId,
  }).ok, false);

  // Only a real super_admin role maps to explicit platform authority.
  assert.equal(tenantStaff.authorizeTenantAdmin({
    sessionUser,
    appUser: { ...appUser, role: "nurse" },
    roleNames: ["super_admin"],
    tenantId: "tenant-b",
  }).ok, true);
});

test("createStaffMember rejects reuse of a null-tenant user by default", async () => {
  const { tenantStaff } = await modules;
  assert.equal(tenantStaff.canReuseStaffEmailForTenant({ tenantId: null }, "tenant-a", false), false);
  assert.equal(tenantStaff.canReuseStaffEmailForTenant({ tenantId: "tenant-b" }, "tenant-a"), false);
  assert.equal(tenantStaff.canReuseStaffEmailForTenant({ tenantId: "tenant-a" }, "tenant-a"), true);
  assert.equal(tenantStaff.canReuseStaffEmailForTenant({ tenantId: "tenant-b" }, "tenant-a", true), true);
  assert.equal(tenantStaff.canReuseStaffEmailForTenant({ tenantId: "tenant-a", isActive: false }, "tenant-a"), false);
  assert.equal(tenantStaff.canReuseStaffEmailForTenant({ tenantId: "tenant-a", deletedAt: new Date() }, "tenant-a"), false);
  assert.equal(tenantStaff.canReuseStaffEmailForTenant(null, "tenant-a"), true);
});

test("non-super-admin cannot read another tenant's users, roles, or staff", async () => {
  const { usersRoute, rolesRoute, staffRoute } = await modules;
  const tenantCaller = { id: "user-1", tenantId: "tenant-a", roles: ["hospital_admin"] };
  const superAdminCaller = { id: "user-2", tenantId: "tenant-a", roles: ["super_admin"] };

  assert.equal(usersRoute.canReadUserInTenant(tenantCaller, "tenant-b"), false);
  assert.equal(usersRoute.canReadUserInTenant(tenantCaller, "tenant-a"), true);
  assert.equal(usersRoute.canReadUserInTenant(superAdminCaller, "tenant-b"), true);

  assert.equal(rolesRoute.canAccessRoleInTenant(tenantCaller, "tenant-b"), false);
  assert.equal(rolesRoute.canAccessRoleInTenant(tenantCaller, "tenant-a"), true);
  assert.equal(rolesRoute.canAccessRoleInTenant(superAdminCaller, "tenant-b"), true);

  assert.equal(staffRoute.canManageStaffInTenant(tenantCaller, "tenant-b"), false);
  assert.equal(staffRoute.canManageStaffInTenant(superAdminCaller, "tenant-b"), true);
});

test("non-super-admin cannot read another tenant's audit logs", async () => {
  const { auditRoute } = await modules;
  const base = {
    currentUserId: "user-1",
    tenantId: "tenant-a",
    requestedTenantId: "tenant-b",
  };

  assert.equal(auditRoute.resolveAuditReadScope({ ...base, roles: ["hospital_admin"] }), null);
  assert.equal(auditRoute.resolveAuditReadScope({ ...base, roles: ["doctor"] }), null);
  assert.equal(auditRoute.resolveAuditReadScope({
    currentUserId: "user-1",
    tenantId: null,
    roles: ["hospital_admin"],
  }), null);

  assert.deepEqual(auditRoute.resolveAuditReadScope({
    ...base,
    requestedTenantId: "tenant-a",
    roles: ["hospital_admin"],
  }), { tenantId: "tenant-a", userId: undefined });

  assert.deepEqual(auditRoute.resolveAuditReadScope({ ...base, roles: ["super_admin"] }), {
    tenantId: "tenant-b",
    userId: undefined,
  });

  assert.equal(auditRoute.resolveAuditReadScope({
    currentUserId: "user-1",
    tenantId: "tenant-a",
    roles: ["doctor"],
    requestedUserId: "other-user",
  }), null);
});

test("unscoped financial export requires an authorized tenant and only emits that tenant's data", async () => {
  const { exportRoute } = await modules;
  assert.equal(exportRoute.requireFinancialExportTenant({ ok: false, tenant: undefined }), null);
  assert.equal(exportRoute.requireFinancialExportTenant({ ok: true, tenant: undefined }), null);
  assert.equal(exportRoute.requireFinancialExportTenant({
    ok: true,
    tenant: { id: "tenant-a", name: "Tenant A", slug: "" },
  }), null);

  const tenant = { id: "tenant-a", name: "Tenant A", slug: "tenant-a" } as any;
  assert.equal(exportRoute.requireFinancialExportTenant({ ok: true, tenant }), tenant);

  const rows = exportRoute.buildFinancialExportRows(tenant, "csv", {
    totalRevenue: 100,
    accountsReceivable: 20,
    totalExpenses: 40,
    accountsPayable: 10,
    netProfit: 60,
    profitMargin: 60,
  }, new Date("2026-01-01T00:00:00.000Z"));
  const values = rows.map((row) => row[1]);

  assert.ok(values.includes("tenant-a"));
  assert.ok(values.includes("Tenant A"));
  assert.ok(!values.includes("tenant-b"));

  // An authorized access object without a resolved concrete tenant cannot export.
  assert.equal(exportRoute.requireFinancialExportTenant({ ok: true, tenant: null }), null);
});

test("patient tenant scope is server-derived; super-admin is not a patient-data bypass", async () => {
  const { patientsRoute } = await modules;
  assert.equal(patientsRoute.resolvePatientTenantId({ tenantId: "tenant-a" }), "tenant-a");
  assert.equal(patientsRoute.resolvePatientTenantId({ tenantId: "tenant-a", role: "super_admin" }), "tenant-a");
  assert.equal(patientsRoute.resolvePatientTenantId({ tenantId: null, role: "super_admin" }), null);
  assert.equal(patientsRoute.resolvePatientTenantId(null), null);
});

test("appointment tenant scope is server-derived and never trusts a client tenantId", async () => {
  const { appointmentsRoute } = await modules;
  assert.equal(appointmentsRoute.resolveAppointmentTenantId({ tenantId: "tenant-a" }), "tenant-a");
  assert.equal(appointmentsRoute.resolveAppointmentTenantId({ tenantId: "tenant-a", role: "super_admin" } as any), "tenant-a");
  assert.equal(appointmentsRoute.resolveAppointmentTenantId({ tenantId: null, role: "super_admin" } as any), null);
  assert.equal(appointmentsRoute.resolveAppointmentTenantId(null), null);
});

test("role and permission aliases normalize without granting cross-tenant access", async () => {
  const { tenantAccess, tenantStaff, rolesRoute, staffRoute, permissionEngine } = await modules;

  assert.equal(tenantAccess.normalizeRole("SUPER ADMIN"), "super_admin");
  assert.equal(tenantStaff.normalizeRole("Hospital-Admin"), "hospital_admin");
  assert.equal(tenantStaff.isExplicitSuperAdmin(["Super Admin"], ""), true);

  assert.equal(tenantAccess.canAccessTenantData({ isSuperAdmin: false, tenantId: "tenant-a" }, "tenant-b"), false);
  assert.equal(tenantAccess.canAccessTenantData({ isSuperAdmin: false, tenantId: "tenant-a" }, "tenant-a"), true);
  assert.equal(tenantAccess.canAccessTenantData({ isSuperAdmin: true }, "tenant-b"), true);

  const aliasedAdmin = { id: "user-1", tenantId: "tenant-a", roles: ["Hospital Admin"] };
  assert.equal(rolesRoute.canAccessRoleInTenant(aliasedAdmin, "tenant-b"), false);
  assert.equal(staffRoute.canManageStaffInTenant(aliasedAdmin, "tenant-b"), false);
  assert.equal(staffRoute.canManageStaffInTenant({
    ...aliasedAdmin,
    roles: ["Super Admin"],
  }, "tenant-b"), true);

  assert.equal(permissionEngine.can(new Map([["patient.read", "global"]]), "patient.read"), true);
});

function planUsageAtLimit() {
  return {
    plan: { id: "catalog:starter_clinic", name: "Starter Clinic", code: "starter_clinic" },
    limits: { staff: 8, clients: 500, storageGb: 25 },
    usage: { staff: 9, clients: 501, storageGb: 26 },
    overLimit: { staff: true, clients: true, storage: true },
    warnings: ["Plan limit reached"],
    upgrade: {
      required: true,
      plan: { name: "Growth Practice", code: "growth_practice" },
      url: "/tenant/tenant-a/billing#plan",
      contactUrl: "/contact",
    },
  } as any;
}

test("plan limit warnings carry upgrade metadata and never lock out creation", async () => {
  const { tenantPlanUsage } = await modules;
  const atLimit = planUsageAtLimit();

  for (const resource of ["staff", "clients", "storage"] as const) {
    const response = tenantPlanUsage.buildPlanLimitWarningResponse(atLimit, resource);
    assert.equal(typeof response.planWarning, "string");
    assert.ok((response.planWarning || "").includes("still"));
    assert.equal(response.message, response.planWarning);
    assert.equal(response.upgradeUrl, "/tenant/tenant-a/billing#plan");
    assert.equal(response.creationBlocked, false);
    assert.equal(response.planLimit?.resource, resource);
    assert.equal(response.planLimit?.upgrade.required, true);
  }

  assert.deepEqual(tenantPlanUsage.buildPlanLimitWarningResponse(null, "staff"), {});
  assert.deepEqual(tenantPlanUsage.buildPlanLimitWarningResponse({
    ...atLimit,
    overLimit: { staff: false, clients: false, storage: false },
    upgrade: { ...atLimit.upgrade, required: false },
  }, "staff"), {});
});

test("storage accounting counts uploaded bytes once and only estimates JSON without an upload", async () => {
  const { tenantStorageUsage } = await modules;
  const payload = { diagnosis: "ok" };

  assert.equal(tenantStorageUsage.buildStorageAccountingBytes(2048, payload), 2048);
  assert.equal(tenantStorageUsage.buildStorageAccountingBytes(-1, payload), tenantStorageUsage.estimateJsonBytes(payload));
  assert.equal(tenantStorageUsage.buildStorageAccountingBytes(0, payload), tenantStorageUsage.estimateJsonBytes(payload));
  assert.equal(tenantStorageUsage.estimateJsonBytes(payload), Buffer.byteLength(JSON.stringify(payload), "utf8"));
});
