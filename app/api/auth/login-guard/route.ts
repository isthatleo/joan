import { NextRequest, NextResponse } from "next/server";
import { and, eq, ilike } from "drizzle-orm";
import { platformDb } from "@/lib/db";
import { tenantSettings, userSettings, users } from "@/lib/db/schema";
import { mergeUserSettings } from "@/lib/user-settings";
import { DEFAULT_TENANT_SECURITY_SETTINGS } from "@/lib/tenant-security";
import {
  findUniqueActiveUserByEmail,
  loadPlatformIdentityByEmail,
  loadPlatformSession,
  loadPlatformTenantBySlug,
  normalizeEmail,
  resolveTenantBranchContext,
} from "@/lib/api/tenant-access";
import { checkRateLimit } from "@/lib/api/utils";
import { getIpAddress } from "@/lib/fingerprinting";

type DbLike = any;
type AppUserLike = {
  id: string;
  email: string | null;
  tenantId: string | null;
  role: string | null;
  fullName: string | null;
  isActive: boolean | null;
  deletedAt?: Date | string | null;
};

async function resolveAppUser(input: { email: string; tenantSlug?: string | null }) {
  const email = normalizeEmail(input.email);
  if (input.tenantSlug) {
    const tenant = await loadPlatformTenantBySlug(input.tenantSlug);
    if (!tenant || tenant.isActive === false || tenant.deletedAt) {
      return { error: NextResponse.json({ allowed: false, reason: "tenant_inactive", error: "This tenant is archived or unavailable." }, { status: 403 }) };
    }
    const context = await resolveTenantBranchContext({ tenantSlug: tenant.slug });
    if (!context) {
      return { error: NextResponse.json({ allowed: false, reason: "tenant_inactive", error: "This tenant is archived or unavailable." }, { status: 403 }) };
    }
    const candidates = await context.db.query.users.findMany({
      where: ilike(users.email, email),
    }).catch(() => []);
    const user = findUniqueActiveUserByEmail(candidates, email) as AppUserLike | null;
    return {
      user,
      hasInvalidCandidate: !user && candidates.length > 0,
      db: context.db as DbLike,
      tenantId: tenant.id,
      tenantSlug: tenant.slug,
    };
  }

  const identity = await loadPlatformIdentityByEmail(email);
  return {
    user: (identity?.user as AppUserLike | undefined) || null,
    hasInvalidCandidate: false,
    db: platformDb as DbLike,
    tenantId: identity?.user.tenantId || null,
    tenantSlug: null,
  };
}

async function getSecuritySettings(db: DbLike, tenantId: string | null) {
  if (!tenantId) return { ...DEFAULT_TENANT_SECURITY_SETTINGS };
  const row = await db.query.tenantSettings.findFirst({
    where: and(eq(tenantSettings.tenantId, tenantId), eq(tenantSettings.key, "security")),
  }).catch(() => null);
  const value = row?.value && typeof row.value === "object" ? (row.value as Record<string, any>) : {};
  return {
    ...DEFAULT_TENANT_SECURITY_SETTINGS,
    ...value,
    ipWhitelist: Array.isArray(value.ipWhitelist) ? value.ipWhitelist.map(String) : [],
    generatedSecurityKeys: Array.isArray(value.generatedSecurityKeys) ? value.generatedSecurityKeys : [],
  };
}

async function readUserSettings(db: DbLike, userId: string) {
  const record = await db.query.userSettings.findFirst({
    where: eq(userSettings.userId, userId),
  }).catch(() => null);
  return mergeUserSettings(record?.settings || {});
}

async function persistUserSettings(db: DbLike, userId: string, settings: any) {
  await db
    .insert(userSettings)
    .values({
      userId,
      settings,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: {
        settings,
        updatedAt: new Date(),
      },
    });
}

function getPasswordExpiryInfo(passwordLastChanged: string, passwordExpirationEnabled: boolean, passwordExpirationDays: number) {
  if (!passwordExpirationEnabled || !passwordLastChanged) {
    return { expired: false, expiresAt: null as string | null };
  }
  const changedAt = new Date(passwordLastChanged);
  if (Number.isNaN(changedAt.getTime())) {
    return { expired: false, expiresAt: null as string | null };
  }
  const expiresAt = new Date(changedAt.getTime() + passwordExpirationDays * 24 * 60 * 60 * 1000);
  return {
    expired: Date.now() >= expiresAt.getTime(),
    expiresAt: expiresAt.toISOString(),
  };
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const action = String(body?.action || "");
  const email = String(body?.email || "").trim().toLowerCase();
  const tenantSlug = typeof body?.tenantSlug === "string" ? body.tenantSlug.trim().toLowerCase() : null;

  if (!action || !email) {
    return NextResponse.json({ error: "Action and email are required" }, { status: 400 });
  }

  const resolved = await resolveAppUser({ email, tenantSlug });
  if ("error" in resolved) return resolved.error;

  const { user, hasInvalidCandidate, db, tenantId, tenantSlug: resolvedSlug } = resolved;
  if (!user) {
    if (action === "precheck") {
      return NextResponse.json({ allowed: false, reason: hasInvalidCandidate ? "inactive" : "unknown" });
    }
    return NextResponse.json({ ok: true });
  }

  if (tenantSlug && user.tenantId && user.tenantId !== tenantId) {
    return NextResponse.json({
      allowed: false,
      reason: "wrong_tenant",
      error: "This account does not belong to this tenant.",
    }, { status: 403 });
  }

  const tenantSecurity = await getSecuritySettings(db, tenantId || user.tenantId || null);
  const mergedSettings = await readUserSettings(db, user.id);
  const lockoutUntil = mergedSettings.security.lockoutUntil ? new Date(mergedSettings.security.lockoutUntil) : null;
  const isLocked = !!lockoutUntil && !Number.isNaN(lockoutUntil.getTime()) && lockoutUntil.getTime() > Date.now();
  const lockExpired = !!lockoutUntil && !Number.isNaN(lockoutUntil.getTime()) && lockoutUntil.getTime() <= Date.now();
  const effectiveSettings = lockExpired
    ? mergeUserSettings({
        ...mergedSettings,
        security: {
          ...mergedSettings.security,
          failedLoginAttempts: 0,
          lockoutUntil: "",
        },
      })
    : mergedSettings;
  if (lockExpired) {
    await persistUserSettings(db, user.id, effectiveSettings);
  }
  const expiry = getPasswordExpiryInfo(
    effectiveSettings.security.passwordLastChanged,
    Boolean((tenantSecurity as any).passwordExpirationEnabled),
    Number((tenantSecurity as any).passwordExpirationDays || 90),
  );

  if (action === "precheck") {
    if (user.isActive === false) {
      return NextResponse.json({
        allowed: false,
        reason: "inactive",
      });
    }

    if (isLocked) {
      return NextResponse.json({
        allowed: false,
        reason: "locked",
        lockoutUntil: lockoutUntil?.toISOString() || null,
        retryAfterSeconds: lockoutUntil ? Math.max(0, Math.ceil((lockoutUntil.getTime() - Date.now()) / 1000)) : 0,
      });
    }
    return NextResponse.json({
      allowed: true,
      passwordExpired: expiry.expired,
      passwordExpiresAt: expiry.expiresAt,
      tenantSlug: resolvedSlug,
    });
  }

  if (action === "record-failure") {
    // Bound how often any single IP can push a given account toward lockout —
    // this endpoint is necessarily pre-auth, so it must not become a free way
    // to lock out an arbitrary victim account.
    const ip = getIpAddress(request) || "unknown";
    if (!checkRateLimit(`login-guard:record-failure:${ip}:${email}`, 8, 15 * 60 * 1000)) {
      return NextResponse.json({ error: "Too many requests" }, { status: 429 });
    }

    const currentAttempts = Number(effectiveSettings.security.failedLoginAttempts || 0) + 1;
    const maxAttempts = Number((tenantSecurity as any).maxFailedLoginAttempts || 5);
    const loginLimitsEnabled = (tenantSecurity as any).loginAttemptLimitsEnabled === false ? false : true;
    const nextSettings = mergeUserSettings({
      ...effectiveSettings,
      security: {
        ...effectiveSettings.security,
        failedLoginAttempts: currentAttempts,
        lockoutUntil: loginLimitsEnabled && currentAttempts >= maxAttempts
          ? new Date(Date.now() + 15 * 60 * 1000).toISOString()
          : effectiveSettings.security.lockoutUntil,
      },
    });
    await persistUserSettings(db, user.id, nextSettings);
    return NextResponse.json({
      ok: true,
      failedLoginAttempts: currentAttempts,
      locked: loginLimitsEnabled && currentAttempts >= maxAttempts,
      lockoutUntil: nextSettings.security.lockoutUntil || null,
    });
  }

  if (action === "record-success") {
    // Only a genuinely authenticated Better Auth session for this exact email
    // may clear the lockout counter.
    const session = await loadPlatformSession(request.headers);
    if (!session?.user?.email || normalizeEmail(session.user.email) !== normalizeEmail(email)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const nextSettings = mergeUserSettings({
      ...effectiveSettings,
      security: {
        ...effectiveSettings.security,
        failedLoginAttempts: 0,
        lockoutUntil: "",
        passwordLastChanged: effectiveSettings.security.passwordLastChanged || new Date().toISOString(),
        forcePasswordChange: expiry.expired ? true : effectiveSettings.security.forcePasswordChange,
      },
    });
    await persistUserSettings(db, user.id, nextSettings);
    return NextResponse.json({
      ok: true,
      passwordExpired: expiry.expired,
      forcePasswordChange: nextSettings.security.forcePasswordChange,
      passwordExpiresAt: expiry.expiresAt,
      userId: user.id,
      tenantSlug: resolvedSlug,
    });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}
