import { config as loadEnv } from "dotenv";

type StaffRole = "hospital_admin" | "doctor" | "nurse" | "pharmacist" | "lab_technician" | "receptionist" | "accountant";

const TENANT_NAME = "Joan E2E Test Hospital";
const TENANT_SLUG = "joan-e2e";
const TENANT_PLAN = "Growth Practice";
const PLAN_CODE = "growth_practice";
const CONTACT_EMAIL = "admin@joane2e.test";
const SEED_TAG = "seed-e2e-tenant";
const SEED_PASSWORD = "Myname@78";

type UserSpec = {
  email: string;
  fullName: string;
  role: StaffRole | "patient";
};

const USER_SPECS: UserSpec[] = [
  { email: "admin@joane2e.test", fullName: "E2E Hospital Administrator", role: "hospital_admin" },
  { email: "doctor@joane2e.test", fullName: "Dr. Evelyn Reed", role: "doctor" },
  { email: "nurse@joane2e.test", fullName: "Nathan Cole, RN", role: "nurse" },
  { email: "pharmacist@joane2e.test", fullName: "Priya Raman, PharmD", role: "pharmacist" },
  { email: "lab@joane2e.test", fullName: "Marcus Lin, MLS", role: "lab_technician" },
  { email: "reception@joane2e.test", fullName: "Olivia Grant", role: "receptionist" },
  { email: "accountant@joane2e.test", fullName: "Daniel Brooks, CPA", role: "accountant" },
  { email: "patient@joane2e.test", fullName: "Amelia Hart", role: "patient" },
];

const PATIENT_SPECS = [
  {
    globalPatientId: "PT-E2E-0001",
    mrn: "MRN-E2E-0001",
    fullName: "Amelia Hart",
    firstName: "Amelia",
    lastName: "Hart",
    email: "patient@joane2e.test",
    phone: "+1-555-0101",
    dob: new Date("1988-04-12T00:00:00.000Z"),
    gender: "female",
    address: "100 E2E Way, Springfield",
  },
  {
    globalPatientId: "PT-E2E-0002",
    mrn: "MRN-E2E-0002",
    fullName: "Noah Bennett",
    firstName: "Noah",
    lastName: "Bennett",
    email: "noah.bennett@joane2e.test",
    phone: "+1-555-0102",
    dob: new Date("1975-09-03T00:00:00.000Z"),
    gender: "male",
    address: "204 E2E Way, Springfield",
  },
  {
    globalPatientId: "PT-E2E-0003",
    mrn: "MRN-E2E-0003",
    fullName: "Sofia Martinez",
    firstName: "Sofia",
    lastName: "Martinez",
    email: "sofia.martinez@joane2e.test",
    phone: "+1-555-0103",
    dob: new Date("1992-12-21T00:00:00.000Z"),
    gender: "female",
    address: "318 E2E Way, Springfield",
  },
] as const;

function parseArgs(argv: string[]) {
  let allowMain = false;
  let branchUrl: string | undefined;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--allow-main") {
      allowMain = true;
      continue;
    }
    if (arg === "--branch-url" || arg === "--database-url") {
      branchUrl = argv[++index];
      if (!branchUrl) throw new Error(`Missing value for ${arg}`);
      continue;
    }
    if (arg.startsWith("--branch-url=")) {
      branchUrl = arg.slice("--branch-url=".length);
      continue;
    }
    if (arg.startsWith("--database-url=")) {
      branchUrl = arg.slice("--database-url=".length);
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  return { allowMain, branchUrl: branchUrl || process.env.TENANT_BRANCH_DATABASE_URL };
}

async function bootstrap() {
  loadEnv();

  const mainDatabaseUrl = process.env.DATABASE_URL;
  if (!mainDatabaseUrl) throw new Error("DATABASE_URL is required");

  const { allowMain, branchUrl } = parseArgs(process.argv.slice(2));
  if (!branchUrl && !allowMain) {
    throw new Error(
      "Refusing to seed the shared main branch. Set TENANT_BRANCH_DATABASE_URL (or pass --branch-url) for a tenant-specific Neon branch, or pass --allow-main for local-only testing.",
    );
  }
  if (branchUrl && branchUrl === mainDatabaseUrl && !allowMain) {
    throw new Error("The provided branch URL matches DATABASE_URL; refusing to treat the shared main branch as a tenant branch. Pass --allow-main for local-only testing.");
  }

  // Better Auth credential identity rows always live on the main branch. Only
  // tenant-owned app rows are routed to the Neon branch through the tenant DB
  // scope; DATABASE_URL is deliberately left pointing at the platform branch.
  const useTenantBranch = Boolean(branchUrl && branchUrl !== mainDatabaseUrl);
  process.env.TENANT_DB_SCOPE = useTenantBranch ? "tenant" : "platform";
  if (useTenantBranch) {
    process.env.TENANT_BRANCH_DATABASE_URL = branchUrl as string;
    process.env.TENANT_CONTEXT_SLUG = TENANT_SLUG;
    delete process.env.TENANT_CONTEXT_TENANT_ID;
  } else {
    delete process.env.TENANT_BRANCH_DATABASE_URL;
    delete process.env.TENANT_CONTEXT_SLUG;
    delete process.env.TENANT_CONTEXT_TENANT_ID;
  }

  const [crypto, bcryptModule, orm, neonModule, neonHttpModule, dbModule, registryModule, appSchema, authSchema, tenantAccess, staffLib, userSettingsLib] = await Promise.all([
    import("node:crypto"),
    import("bcryptjs"),
    import("drizzle-orm"),
    import("@neondatabase/serverless"),
    import("drizzle-orm/neon-http"),
    import("@/lib/db"),
    import("@/lib/tenant-db/registry"),
    import("@/lib/db/schema"),
    import("@/lib/auth-schema"),
    import("@/lib/tenant-access-control"),
    import("@/lib/tenant-staff"),
    import("@/lib/user-settings"),
  ]);

  const bcrypt = bcryptModule.default;
  const { and, eq, ilike, isNull } = orm;
  const { neon } = neonModule;
  const { drizzle: drizzleAuth } = neonHttpModule;
  const { db, platformDb } = dbModule;
  const { ensureTenantBranchRow } = registryModule;
  const authSql = neon(mainDatabaseUrl, { fullResults: false });
  const authDb = drizzleAuth(authSql, { schema: authSchema });
  const { ensureTenantRoles } = tenantAccess;
  const { normalizeRole, STAFF_ROLES, upsertForcePasswordSettings } = staffLib;
  const { mergeUserSettings } = userSettingsLib;
  const { branches, departments, patients, permissions, roles, tenants, userRoles, userSettings, users } = appSchema;

  const REQUIRED_ROLES = [...STAFF_ROLES, "patient"] as const;

  const counts = {
    tenantsCreated: 0,
    tenantsRepaired: 0,
    rolesCreated: 0,
    rolesTotal: 0,
    permissionsCreated: 0,
    permissionsTotal: 0,
    usersCreated: 0,
    usersRepaired: 0,
    roleAssignmentsCreated: 0,
    userSettingsCreated: 0,
    userSettingsRepaired: 0,
    authUsersCreated: 0,
    authCredentialsCreated: 0,
    authCredentialsRepaired: 0,
    patientsCreated: 0,
    departmentsCreated: 0,
    branchesCreated: 0,
  };

  const skipped: string[] = [];
  const conflicts: string[] = [];

  function asObject(value: unknown): Record<string, unknown> {
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  }

  async function passwordMatches(plain: string, hash: string | null | undefined) {
    if (!hash) return false;
    try {
      return await bcrypt.compare(plain, hash);
    } catch {
      return false;
    }
  }

  async function resolvePasswordHash(existingHash?: string | null) {
    if (await passwordMatches(SEED_PASSWORD, existingHash)) {
      return { hash: existingHash as string, mismatch: false };
    }
    return { hash: await bcrypt.hash(SEED_PASSWORD, 12), mismatch: Boolean(existingHash) };
  }

  async function preflight() {
    const bySlug = await platformDb.query.tenants.findFirst({ where: eq(tenants.slug, TENANT_SLUG) });
    const byName = await platformDb.query.tenants.findFirst({ where: eq(tenants.name, TENANT_NAME) });

    if (bySlug && byName && bySlug.id !== byName.id) {
      conflicts.push(`tenant slug ${TENANT_SLUG} and tenant name ${TENANT_NAME} resolve to different tenant ids`);
    }

    const existingTenant = bySlug ?? byName;
    if (existingTenant) {
      if (existingTenant.slug !== TENANT_SLUG) conflicts.push(`existing tenant ${existingTenant.id} has slug ${existingTenant.slug}`);
      if (existingTenant.name !== TENANT_NAME) conflicts.push(`existing tenant ${existingTenant.id} has name ${existingTenant.name}`);
      if (existingTenant.plan !== TENANT_PLAN) conflicts.push(`existing tenant ${existingTenant.id} has plan ${existingTenant.plan}`);
      if (existingTenant.contactEmail && existingTenant.contactEmail.toLowerCase() !== CONTACT_EMAIL) {
        conflicts.push(`existing tenant ${existingTenant.id} has contact email ${existingTenant.contactEmail}`);
      }

      const metadata = asObject(existingTenant.metadata);
      if (metadata.planCode && metadata.planCode !== PLAN_CODE) conflicts.push(`existing tenant metadata.planCode is ${String(metadata.planCode)}`);
      if (metadata.seededBy && metadata.seededBy !== SEED_TAG) conflicts.push(`existing tenant metadata.seededBy is ${String(metadata.seededBy)}`);
    }

    for (const spec of USER_SPECS) {
      const existingUser = await db.query.users.findFirst({ where: ilike(users.email, spec.email) });
      if (!existingUser) continue;
      if (!existingTenant || !existingUser.tenantId || existingUser.tenantId !== existingTenant.id) {
        conflicts.push(`email ${spec.email} already belongs to another tenant scope`);
        continue;
      }
      if (normalizeRole(existingUser.role) !== normalizeRole(spec.role)) {
        conflicts.push(`existing user ${spec.email} has role ${existingUser.role}`);
      }
      if (existingUser.fullName && existingUser.fullName !== spec.fullName) {
        conflicts.push(`existing user ${spec.email} has full name ${existingUser.fullName}`);
      }
    }

    for (const spec of PATIENT_SPECS) {
      const existingPatient = await db.query.patients.findFirst({ where: eq(patients.globalPatientId, spec.globalPatientId) });
      if (!existingPatient) continue;
      if (!existingTenant || !existingPatient.tenantId || existingPatient.tenantId !== existingTenant.id) {
        conflicts.push(`patient ${spec.globalPatientId} already belongs to another tenant scope`);
      } else if (existingPatient.fullName && existingPatient.fullName !== spec.fullName) {
        conflicts.push(`patient ${spec.globalPatientId} has full name ${existingPatient.fullName}`);
      }
    }

    return existingTenant ?? null;
  }

  async function ensureTenant(existingTenant: typeof tenants.$inferSelect | null) {
    const now = new Date();
    if (!existingTenant) {
      const [created] = await platformDb
        .insert(tenants)
        .values({
          name: TENANT_NAME,
          slug: TENANT_SLUG,
          plan: TENANT_PLAN,
          contactEmail: CONTACT_EMAIL,
          isActive: true,
          provisioningStatus: "active",
          provisionedAt: now,
          metadata: { planCode: PLAN_CODE, seededBy: SEED_TAG },
        })
        .returning();
      counts.tenantsCreated += 1;
      return created;
    }

    const metadata = asObject(existingTenant.metadata);
    const patch: Partial<typeof tenants.$inferInsert> = {};
    if (existingTenant.isActive !== true) patch.isActive = true;
    if (existingTenant.provisioningStatus !== "active") patch.provisioningStatus = "active";
    if (!existingTenant.provisionedAt) patch.provisionedAt = now;
    if (existingTenant.deletedAt) patch.deletedAt = null;
    if (existingTenant.scheduledPurgeAt) patch.scheduledPurgeAt = null;
    if (!existingTenant.contactEmail) patch.contactEmail = CONTACT_EMAIL;
    if (metadata.planCode !== PLAN_CODE || metadata.seededBy !== SEED_TAG) {
      patch.metadata = { ...metadata, planCode: PLAN_CODE, seededBy: SEED_TAG };
    }

    if (!Object.keys(patch).length) {
      skipped.push(`tenant ${TENANT_SLUG} already active with expected metadata`);
      return existingTenant;
    }

    const [updated] = await platformDb.update(tenants).set({ ...patch, updatedAt: now }).where(eq(tenants.id, existingTenant.id)).returning();
    counts.tenantsRepaired += 1;
    return updated ?? existingTenant;
  }

  async function ensureCredentialUser(spec: UserSpec, passwordHash: string) {
    const authUser = await authDb.query.user.findFirst({ where: ilike(authSchema.user.email, spec.email) });
    let authUserId = authUser?.id;
    if (!authUserId) {
      authUserId = crypto.randomUUID();
      const now = new Date();
      await authDb.insert(authSchema.user).values({
        id: authUserId,
        name: spec.fullName,
        email: spec.email,
        emailVerified: true,
        image: null,
        createdAt: now,
        updatedAt: now,
      });
      counts.authUsersCreated += 1;
    }

    const credential = await authDb.query.account.findFirst({
      where: and(eq(authSchema.account.userId, authUserId), eq(authSchema.account.providerId, "credential")),
    });
    if (!credential) {
      const now = new Date();
      await authDb.insert(authSchema.account).values({
        id: crypto.randomUUID(),
        accountId: authUserId,
        providerId: "credential",
        userId: authUserId,
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      });
      counts.authCredentialsCreated += 1;
    } else if (!credential.password) {
      await authDb.update(authSchema.account).set({ password: passwordHash, updatedAt: new Date() }).where(eq(authSchema.account.id, credential.id));
      counts.authCredentialsRepaired += 1;
    } else if (await passwordMatches(SEED_PASSWORD, credential.password)) {
      skipped.push(`${spec.email}: credential password already matches the seed password`);
    } else {
      skipped.push(`${spec.email}: existing credential password differs from the seed password; left unchanged`);
    }
  }

  async function ensureUserSettings(userId: string, spec: UserSpec, linkedPatientId: string | null) {
    const now = new Date();
    const existing = await db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) });

    if (!existing) {
      if (spec.role === "patient" && linkedPatientId) {
        const settings = mergeUserSettings({
          workflow: { linkedPatientId },
          security: { forcePasswordChange: false, passwordLastChanged: now.toISOString() },
        });
        await db.insert(userSettings).values({ userId, settings, updatedAt: now });
      } else {
        await upsertForcePasswordSettings(userId, false, {
          staffProfile: {
            department: "General Medicine",
            title: spec.role.replace(/_/g, " "),
            provisionedAt: now.toISOString(),
          },
        });
      }
      counts.userSettingsCreated += 1;
      return;
    }

    if (spec.role === "patient" && linkedPatientId) {
      const current = asObject(existing.settings);
      const workflow = asObject(current.workflow);
      if (!workflow.linkedPatientId) {
        const merged = mergeUserSettings({ ...current, workflow: { ...workflow, linkedPatientId } });
        await db
          .update(userSettings)
          .set({ settings: { ...current, ...merged }, updatedAt: now })
          .where(eq(userSettings.id, existing.id));
        counts.userSettingsRepaired += 1;
      } else if (String(workflow.linkedPatientId) !== linkedPatientId) {
        skipped.push(`${spec.email}: existing linked patient left unchanged`);
      } else {
        skipped.push(`${spec.email}: patient portal link already present`);
      }
      return;
    }

    skipped.push(`${spec.email}: user settings already present`);
  }

  async function main() {
    const existingTenant = await preflight();
    const tenantsInTargetDatabase = await platformDb.select({ id: tenants.id, slug: tenants.slug }).from(tenants);
    if (conflicts.length) {
      console.log(
        JSON.stringify(
          {
            ok: false,
            databaseTarget: useTenantBranch ? "TENANT_BRANCH_DATABASE_URL (tenant branch)" : "DATABASE_URL (--allow-main)",
            authTarget: "DATABASE_URL (main branch)",
            tenantsInTargetDatabase: tenantsInTargetDatabase.length,
            conflicts,
            skipped,
          },
          null,
          2,
        ),
      );
      process.exitCode = 1;
      return;
    }

    const tenant = await ensureTenant(existingTenant);
    const now = new Date();

    await ensureTenantBranchRow(db, {
      id: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      plan: tenant.plan,
      contactEmail: tenant.contactEmail,
    });

    const roleIdsBefore = new Set((await db.query.roles.findMany({ where: eq(roles.tenantId, tenant.id), columns: { id: true } })).map((row) => row.id));
    const permissionIdsBefore = new Set((await db.query.permissions.findMany({ columns: { id: true } })).map((row) => row.id));
    const { roles: roleRows, permissions: permissionRows } = await ensureTenantRoles(tenant.id);
    counts.rolesCreated = roleRows.filter((role) => !roleIdsBefore.has(role.id)).length;
    counts.rolesTotal = roleRows.length;
    counts.permissionsCreated = permissionRows.filter((permission) => !permissionIdsBefore.has(permission.id)).length;
    counts.permissionsTotal = permissionRows.length;

    const missingRoles = REQUIRED_ROLES.filter((name) => !roleRows.some((role) => normalizeRole(role.name) === name));
    if (missingRoles.length) throw new Error(`Missing required tenant roles: ${missingRoles.join(", ")}`);
    const roleByName = new Map(roleRows.map((role) => [normalizeRole(role.name), role]));

    const existingDepartment = await db.query.departments.findFirst({
      where: and(eq(departments.tenantId, tenant.id), eq(departments.name, "General Medicine"), isNull(departments.deletedAt)),
    });
    if (!existingDepartment) {
      await db.insert(departments).values({ tenantId: tenant.id, name: "General Medicine" });
      counts.departmentsCreated += 1;
    } else {
      skipped.push(`department General Medicine already exists (${existingDepartment.id})`);
    }

    const existingBranch = await db.query.branches.findFirst({
      where: and(eq(branches.tenantId, tenant.id), eq(branches.name, "Main Campus"), isNull(branches.deletedAt)),
    });
    if (!existingBranch) {
      await db.insert(branches).values({ tenantId: tenant.id, name: "Main Campus", address: "100 E2E Way, Springfield" });
      counts.branchesCreated += 1;
    } else {
      skipped.push(`branch Main Campus already exists (${existingBranch.id})`);
    }

    let linkedPatientId: string | null = null;
    for (const spec of PATIENT_SPECS) {
      const existingPatient = await db.query.patients.findFirst({ where: eq(patients.globalPatientId, spec.globalPatientId) });
      if (!existingPatient) {
        const [created] = await db
          .insert(patients)
          .values({
            tenantId: tenant.id,
            globalPatientId: spec.globalPatientId,
            mrn: spec.mrn,
            fullName: spec.fullName,
            firstName: spec.firstName,
            lastName: spec.lastName,
            email: spec.email,
            phone: spec.phone,
            dob: spec.dob,
            gender: spec.gender,
            address: spec.address,
            status: "active",
          })
          .returning();
        linkedPatientId = linkedPatientId ?? created.id;
        counts.patientsCreated += 1;
      } else {
        linkedPatientId = linkedPatientId ?? existingPatient.id;
        skipped.push(`patient ${spec.globalPatientId} already exists (${existingPatient.id})`);
      }
    }

    let adminUserId: string | null = null;
    for (const spec of USER_SPECS) {
      const existingUser = await db.query.users.findFirst({ where: ilike(users.email, spec.email) });
      const passwordHashInfo = await resolvePasswordHash(existingUser?.passwordHash);
      let user = existingUser;

      if (!existingUser) {
        const [created] = await db
          .insert(users)
          .values({
            tenantId: tenant.id,
            email: spec.email,
            fullName: spec.fullName,
            role: spec.role,
            isActive: true,
            passwordHash: passwordHashInfo.hash,
          })
          .returning();
        user = created;
        counts.usersCreated += 1;
      } else {
        const patch: Partial<typeof users.$inferInsert> = {};
        if (existingUser.isActive !== true) patch.isActive = true;
        if (!existingUser.passwordHash && !passwordHashInfo.mismatch) patch.passwordHash = passwordHashInfo.hash;
        if (Object.keys(patch).length) {
          const [updated] = await db.update(users).set({ ...patch, updatedAt: now }).where(eq(users.id, existingUser.id)).returning();
          user = updated ?? existingUser;
          counts.usersRepaired += 1;
        } else {
          skipped.push(`${spec.email}: user already present and active`);
        }
        if (passwordHashInfo.mismatch) {
          skipped.push(`${spec.email}: existing app password hash differs from the seed password; left unchanged`);
        }
      }

      if (!user) throw new Error(`Failed to resolve app user for ${spec.email}`);
      const role = roleByName.get(normalizeRole(spec.role));
      if (!role) throw new Error(`Missing tenant role for ${spec.email}: ${spec.role}`);
      const assignment = await db.query.userRoles.findFirst({ where: and(eq(userRoles.userId, user.id), eq(userRoles.roleId, role.id)) });
      if (!assignment) {
        await db.insert(userRoles).values({ userId: user.id, roleId: role.id });
        counts.roleAssignmentsCreated += 1;
      } else {
        skipped.push(`${spec.email}: role ${spec.role} already assigned`);
      }

      await ensureUserSettings(user.id, spec, spec.role === "patient" ? linkedPatientId : null);
      await ensureCredentialUser(spec, passwordHashInfo.hash);

      if (spec.email === CONTACT_EMAIL) adminUserId = user.id;
    }

    if (adminUserId && tenant.adminUserId !== adminUserId) {
      await platformDb.update(tenants).set({ adminUserId, updatedAt: now }).where(eq(tenants.id, tenant.id));
      counts.tenantsRepaired += 1;
    }

    const tenantRow = await platformDb.query.tenants.findFirst({ where: eq(tenants.slug, TENANT_SLUG) });
    const userRows = await db
      .select({ id: users.id, email: users.email, role: users.role, isActive: users.isActive, hasHash: users.passwordHash })
      .from(users)
      .where(eq(users.tenantId, tenant.id));
    const roleRowsForVerification = await db.select({ name: roles.name }).from(roles).where(eq(roles.tenantId, tenant.id));
    const assignmentRows = await db
      .select({ userId: userRoles.userId, roleName: roles.name })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(eq(roles.tenantId, tenant.id));
    const patientRows = await db.select({ id: patients.id, globalPatientId: patients.globalPatientId }).from(patients).where(eq(patients.tenantId, tenant.id));
    const departmentRows = await db.select({ id: departments.id }).from(departments).where(and(eq(departments.tenantId, tenant.id), isNull(departments.deletedAt)));
    const branchRows = await db.select({ id: branches.id }).from(branches).where(and(eq(branches.tenantId, tenant.id), isNull(branches.deletedAt)));
    const portalUser = userRows.find((row) => row.email === "patient@joane2e.test");
    const portalSettings = portalUser ? await db.query.userSettings.findFirst({ where: eq(userSettings.userId, portalUser.id) }) : null;
    const portalWorkflow = asObject(asObject(portalSettings?.settings).workflow);

    const verification = {
      tenantFound: Boolean(tenantRow),
      tenantProvisioningStatus: tenantRow?.provisioningStatus ?? null,
      tenantMetadataPlanCode: asObject(tenantRow?.metadata).planCode ?? null,
      tenantMetadataSeededBy: asObject(tenantRow?.metadata).seededBy ?? null,
      users: userRows.length,
      activeUsersWithHash: userRows.filter((row) => row.isActive === true && Boolean(row.hasHash)).length,
      tenantRoles: roleRowsForVerification.length,
      roleAssignments: assignmentRows.length,
      patients: patientRows.length,
      departments: departmentRows.length,
      branches: branchRows.length,
      portalLinkedPatientId: portalWorkflow.linkedPatientId ? String(portalWorkflow.linkedPatientId) : null,
    };

    const verificationQueries = [
      `SELECT id, slug, name, plan, provisioning_status, metadata FROM tenants WHERE slug = '${TENANT_SLUG}';`,
      `SELECT id, email, role, is_active FROM users WHERE tenant_id = '${tenant.id}' ORDER BY email;`,
      `SELECT r.name, COUNT(ur.user_id) AS user_count FROM roles r LEFT JOIN user_roles ur ON ur.role_id = r.id WHERE r.tenant_id = '${tenant.id}' GROUP BY r.name ORDER BY r.name;`,
      `SELECT id, global_patient_id, full_name FROM patients WHERE tenant_id = '${tenant.id}' ORDER BY global_patient_id;`,
      `SELECT id, name FROM departments WHERE tenant_id = '${tenant.id}' AND deleted_at IS NULL;`,
      `SELECT id, name FROM branches WHERE tenant_id = '${tenant.id}' AND deleted_at IS NULL;`,
    ];

    console.log(
      JSON.stringify(
        {
          ok: true,
          databaseTarget: useTenantBranch ? "TENANT_BRANCH_DATABASE_URL (tenant branch)" : "DATABASE_URL (--allow-main)",
          authTarget: "DATABASE_URL (main branch)",
          tenantsInTargetDatabase: tenantsInTargetDatabase.length,
          tenant: { id: tenant.id, slug: tenant.slug, name: tenant.name },
          seededEmails: USER_SPECS.map((spec) => spec.email),
          counts,
          verification,
          skipped,
          verificationQueries,
        },
        null,
        2,
      ),
    );
  }

  await main();
}

bootstrap().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(
    message
      .replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[redacted-database-url]")
      .replace(/Bearer\s+\S+/gi, "Bearer [redacted]"),
  );
  process.exit(1);
});
