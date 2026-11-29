import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { auditLogs } from "@/lib/db/schema";
import { and, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import { getRequestUserFromHeaders, normalizeRole } from "@/lib/api/tenant-access";
import { z } from "zod";

const logActionSchema = z.object({
  action: z.string().min(1),
  entity: z.string().min(1),
  entityId: z.string().optional(),
  metadata: z.record(z.string(), z.any()).optional(),
});

export type AuditReadScope = {
  tenantId?: string;
  userId?: string;
};

export type AuditScopeInput = {
  currentUserId: string;
  tenantId?: string | null;
  roles: readonly string[];
  requestedTenantId?: string | null;
  requestedUserId?: string | null;
};

/**
 * Non-super-admins are confined to their own tenantId. Only an explicit
 * super_admin role may request another tenant (or omit tenantId for all tenants).
 */
export function resolveAuditReadScope(input: AuditScopeInput): AuditReadScope | null {
  const isSuperAdmin = input.roles.some((role) => normalizeRole(role) === "super_admin");
  const requestedTenantId = input.requestedTenantId?.toString() || undefined;
  const requestedUserId = input.requestedUserId?.toString() || undefined;

  if (isSuperAdmin) {
    return { tenantId: requestedTenantId, userId: requestedUserId };
  }

  const ownTenantId = input.tenantId?.toString() || undefined;
  if (!ownTenantId || !input.currentUserId) return null;
  if (requestedTenantId && requestedTenantId !== ownTenantId) return null;

  const isHospitalAdmin = input.roles.some((role) => normalizeRole(role) === "hospital_admin");
  if (!isHospitalAdmin && requestedUserId && requestedUserId !== input.currentUserId) return null;

  return {
    tenantId: ownTenantId,
    userId: isHospitalAdmin ? requestedUserId : requestedUserId || input.currentUserId,
  };
}

function buildAuditConditions(
  scope: AuditReadScope,
  filters: { action?: string; entity?: string; startDate?: Date; endDate?: Date },
): SQL[] {
  const conditions: SQL[] = [];
  if (scope.tenantId) conditions.push(eq(auditLogs.tenantId, scope.tenantId));
  if (scope.userId) conditions.push(eq(auditLogs.userId, scope.userId));
  if (filters.action) conditions.push(eq(auditLogs.action, filters.action));
  if (filters.entity) conditions.push(eq(auditLogs.entity, filters.entity));
  if (filters.startDate) conditions.push(gte(auditLogs.createdAt, filters.startDate));
  if (filters.endDate) conditions.push(lte(auditLogs.createdAt, filters.endDate));
  return conditions;
}

/**
 * All audit-log data access is funnelled through these helpers. They still use
 * `@/lib/db`, but the verified `scope.tenantId` is the value a future
 * tenant-aware database layer must use for branch routing; client-supplied
 * tenant ids never select the database here.
 */
async function selectAuditLogs(
  scope: AuditReadScope,
  filters: { action?: string; entity?: string; startDate?: Date; endDate?: Date },
) {
  const conditions = buildAuditConditions(scope, filters);
  const query = conditions.length
    ? db.select().from(auditLogs).where(and(...conditions))
    : db.select().from(auditLogs);
  return query.orderBy(desc(auditLogs.createdAt));
}

async function selectAuditLogById(scope: AuditReadScope, id: string) {
  const conditions = [...buildAuditConditions(scope, {}), eq(auditLogs.id, id)];
  const [log] = await db.select().from(auditLogs).where(and(...conditions)).limit(1);
  return log;
}

async function insertTenantAuditLog(entry: typeof auditLogs.$inferInsert) {
  const [log] = await db.insert(auditLogs).values(entry).returning();
  return log;
}

function countByAction(logs: Array<{ action?: string | null }>) {
  const stats: Record<string, number> = {};
  for (const log of logs) {
    const action = log.action || "unknown";
    stats[action] = (stats[action] || 0) + 1;
  }
  return stats;
}

async function resolveCurrentUser(request: NextRequest) {
  const { user, roles } = await getRequestUserFromHeaders(request.headers);
  if (!user?.id) return null;
  return { appUser: user, roles: roles.map(normalizeRole) };
}

export async function GET(request: NextRequest) {
  try {
    const current = await resolveCurrentUser(request);
    if (!current) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    const action = searchParams.get("action") || undefined;
    const entity = searchParams.get("entity") || undefined;
    const startDate = searchParams.get("startDate") ? new Date(searchParams.get("startDate")!) : undefined;
    const endDate = searchParams.get("endDate") ? new Date(searchParams.get("endDate")!) : undefined;
    const limit = searchParams.get("limit") ? parseInt(searchParams.get("limit")!) : 100;
    const offset = searchParams.get("offset") ? parseInt(searchParams.get("offset")!) : 0;

    const scope = resolveAuditReadScope({
      currentUserId: current.appUser.id,
      tenantId: current.appUser.tenantId,
      roles: current.roles,
      requestedTenantId: searchParams.get("tenantId"),
      requestedUserId: searchParams.get("userId"),
    });
    if (!scope) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    // Get single audit log, still filtered by the verified tenant scope.
    if (id) {
      const log = await selectAuditLogById(scope, id);
      if (!log) {
        return NextResponse.json({ error: "Audit log not found" }, { status: 404 });
      }
      return NextResponse.json(log);
    }

    // Get stats
    if (searchParams.get("stats") === "true") {
      const rows = await selectAuditLogs(scope, { action, entity, startDate, endDate });
      if (scope.userId) {
        return NextResponse.json({
          totalActions: rows.length,
          actionsByType: countByAction(rows),
          lastActivity: rows[0]?.createdAt ?? null,
        });
      }
      return NextResponse.json(countByAction(rows));
    }

    const allLogs = await selectAuditLogs(scope, { action, entity, startDate, endDate });
    const logs = allLogs.slice(offset, offset + limit);

    return NextResponse.json(logs);
  } catch (error) {
    console.error("Error fetching audit logs:", error);
    return NextResponse.json({ error: "Failed to fetch audit logs" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const current = await resolveCurrentUser(request);
    if (!current) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const isSuperAdmin = current.roles.includes("super_admin");
    if (!isSuperAdmin && !current.appUser.tenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const data = await request.json();
    const validatedData = logActionSchema.parse(data);
    // Always attribute the entry to the authenticated caller and their verified
    // tenant — never trust a client-supplied userId or tenantId.
    const log = await insertTenantAuditLog({
      tenantId: current.appUser.tenantId || null,
      userId: current.appUser.id,
      action: validatedData.action,
      entity: validatedData.entity,
      entityId: validatedData.entityId || null,
      metadata: validatedData.metadata ?? null,
      createdAt: new Date(),
    });
    return NextResponse.json(log, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Invalid data", details: error.issues }, { status: 400 });
    }
    console.error("Error logging action:", error);
    return NextResponse.json({ error: "Failed to log action" }, { status: 500 });
  }
}
