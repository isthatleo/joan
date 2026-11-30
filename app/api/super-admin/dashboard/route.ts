import { NextRequest, NextResponse } from "next/server";
import { and, asc, desc, eq, gte, isNull, lte, or, sql } from "drizzle-orm";
import { platformDb } from "@/lib/db";
import { requireSuperAdmin } from "@/lib/platform-billing";
import {
  activityLogs,
  appointments,
  auditLogs,
  feedbacks,
  integrations,
  patients,
  roles,
  securityEvents,
  subscriptions,
  subscriptionPlans,
  tenantModules,
  tenants,
  userRoles,
  userSessions,
  users,
} from "@/lib/db/schema";

function toNumber(value: unknown) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? number : 0;
}

function percentChange(current: number, previous: number) {
  if (!previous) return current > 0 ? 100 : 0;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

function formatUptime(seconds: number) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)}m`;
}

function monthBuckets(now: Date) {
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - index), 1));
    const month = date.toLocaleString("en", { month: "short", timeZone: "UTC" });
    return `${month} ${String(date.getUTCFullYear()).slice(-2)}`;
  });
}

function fillRevenueTrend(buckets: string[], rows: any[]) {
  const totals = new Map(rows.map((row) => [String(row.month), toNumber(row.revenue)]));
  return buckets.map((month) => ({
    month,
    revenue: totals.get(month) || 0,
    hospitals: 0,
  }));
}

function fillHospitalTrend(buckets: string[], rows: any[]) {
  const totals = new Map(rows.map((row) => [String(row.month), toNumber(row.hospitals)]));
  return buckets.map((month) => ({
    month,
    revenue: 0,
    hospitals: totals.get(month) || 0,
  }));
}

function formatDateOnly(value: unknown) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : "";
}

function selectPlatformRevenue(stats: any) {
  const paymentCount = toNumber(stats?.paymentCount);
  return {
    total: paymentCount ? toNumber(stats?.paymentTotal) : toNumber(stats?.invoiceTotal),
    today: paymentCount ? toNumber(stats?.paymentToday) : toNumber(stats?.invoiceToday),
    yesterday: paymentCount ? toNumber(stats?.paymentYesterday) : toNumber(stats?.invoiceYesterday),
    thisMonth: paymentCount ? toNumber(stats?.paymentThisMonth) : toNumber(stats?.invoiceThisMonth),
    previousMonth: paymentCount ? toNumber(stats?.paymentPreviousMonth) : toNumber(stats?.invoicePreviousMonth),
    transactionCount: paymentCount || toNumber(stats?.paidInvoiceCount),
    source: paymentCount ? "payments" : "paid_invoices",
  };
}

export async function GET(request: NextRequest) {
  try {
    const access = await requireSuperAdmin(request);
    if (!access.ok) return access.response;

    const startedAt = Date.now();
    const now = new Date();
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const tomorrowStart = new Date(dayStart);
    tomorrowStart.setDate(dayStart.getDate() + 1);
    const yesterdayStart = new Date(dayStart);
    yesterdayStart.setDate(dayStart.getDate() - 1);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const previousMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const last24Hours = new Date(now);
    last24Hours.setDate(now.getDate() - 1);
    const last30Days = new Date(now);
    last30Days.setDate(now.getDate() - 30);
    const sixMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
    const thirtyDaysFromNow = new Date(now);
    thirtyDaysFromNow.setDate(now.getDate() + 30);
    const trendBuckets = monthBuckets(now);

    const [
      tenantStats,
      patientStats,
      userStats,
      appointmentStats,
      activityStats,
      sessionStats,
      securityStats,
      feedbackStats,
      integrationStats,
      roleStats,
      enabledModuleStats,
      platformAdminStats,
      activeSubscriptionStats,
      lifecycleDistribution,
      provisioningDistribution,
    ] = await Promise.all([
      platformDb
        .select({
          total: sql<number>`count(*)`,
          active: sql<number>`count(case when ${tenants.isActive} = true then 1 end)`,
          inactive: sql<number>`count(case when ${tenants.isActive} = false then 1 end)`,
          newThisMonth: sql<number>`count(case when ${tenants.createdAt} >= ${monthStart} then 1 end)`,
          newPreviousMonth: sql<number>`count(case when ${tenants.createdAt} >= ${previousMonthStart} and ${tenants.createdAt} < ${monthStart} then 1 end)`,
        })
        .from(tenants),
      platformDb
        .select({
          total: sql<number>`count(*)`,
          newThisMonth: sql<number>`count(case when ${patients.createdAt} >= ${monthStart} then 1 end)`,
          newPreviousMonth: sql<number>`count(case when ${patients.createdAt} >= ${previousMonthStart} and ${patients.createdAt} < ${monthStart} then 1 end)`,
        })
        .from(patients),
      platformDb
        .select({
          total: sql<number>`count(*)`,
          active: sql<number>`count(case when ${users.isActive} = true then 1 end)`,
        })
        .from(users),
      platformDb
        .select({
          today: sql<number>`count(case when ${appointments.scheduledAt} >= ${dayStart} and ${appointments.scheduledAt} < ${tomorrowStart} then 1 end)`,
          yesterday: sql<number>`count(case when ${appointments.scheduledAt} >= ${yesterdayStart} and ${appointments.scheduledAt} < ${dayStart} then 1 end)`,
          completedToday: sql<number>`count(case when ${appointments.scheduledAt} >= ${dayStart} and ${appointments.scheduledAt} < ${tomorrowStart} and ${appointments.status} = 'completed' then 1 end)`,
        })
        .from(appointments),
      platformDb
        .select({
          events24h: sql<number>`count(case when ${activityLogs.timestamp} >= ${last24Hours} then 1 end)`,
          activeUsers24h: sql<number>`count(distinct case when ${activityLogs.timestamp} >= ${last24Hours} then ${activityLogs.userId} end)`,
          failures24h: sql<number>`count(case when ${activityLogs.timestamp} >= ${last24Hours} and coalesce(${activityLogs.status}, 'success') != 'success' then 1 end)`,
        })
        .from(activityLogs),
      platformDb
        .select({
          activeSessions: sql<number>`count(distinct ${userSessions.userId})`,
          activeSessions24h: sql<number>`count(distinct case when ${userSessions.lastActivityAt} >= ${last24Hours} then ${userSessions.userId} end)`,
        })
        .from(userSessions)
        .where(and(
          eq(userSessions.isActive, true),
          sql`${userSessions.expiresAt} > ${now}`,
          sql`${userSessions.logoutAt} is null`
        )),
      platformDb
        .select({
          total: sql<number>`count(*)`,
          unresolved: sql<number>`count(case when ${securityEvents.isResolved} = false then 1 end)`,
          critical: sql<number>`count(case when lower(coalesce(${securityEvents.severity}, '')) in ('critical', 'high') and ${securityEvents.isResolved} = false then 1 end)`,
        })
        .from(securityEvents),
      platformDb
        .select({
          open: sql<number>`count(case when lower(${feedbacks.status}) in ('open', 'pending', 'in_progress') then 1 end)`,
          urgent: sql<number>`count(case when lower(${feedbacks.priority}) in ('urgent', 'high') and lower(${feedbacks.status}) not in ('resolved', 'closed') then 1 end)`,
        })
        .from(feedbacks),
      platformDb
        .select({
          total: sql<number>`count(*)`,
          active: sql<number>`count(case when ${integrations.isActive} = true then 1 end)`,
          errors: sql<number>`count(case when lower(coalesce(${integrations.status}, '')) = 'error' then 1 end)`,
        })
        .from(integrations),
      platformDb.select({ total: sql<number>`count(*)` }).from(roles),
      platformDb
        .select({ total: sql<number>`count(*)::int` })
        .from(tenantModules)
        .where(and(eq(tenantModules.isEnabled, true), isNull(tenantModules.deletedAt))),
      platformDb
        .select({ total: sql<number>`count(distinct ${users.id})::int` })
        .from(users)
        .leftJoin(userRoles, eq(userRoles.userId, users.id))
        .leftJoin(roles, eq(roles.id, userRoles.roleId))
        .where(
          and(
            isNull(users.deletedAt),
            isNull(users.tenantId),
            or(eq(users.role, "super_admin"), eq(roles.name, "super_admin"))
          )
        ),
      platformDb
        .select({ total: sql<number>`count(*)::int` })
        .from(subscriptions)
        .where(
          and(
            sql`lower(coalesce(${subscriptions.status}, '')) = 'active'`,
            gte(subscriptions.currentPeriodEnd, now),
            isNull(subscriptions.deletedAt)
          )
        ),
      platformDb
        .select({
          status: sql<string>`case when ${tenants.isActive} = true then 'active' else 'inactive' end`,
          count: sql<number>`count(*)::int`,
        })
        .from(tenants)
        .where(isNull(tenants.deletedAt))
        .groupBy(sql`case when ${tenants.isActive} = true then 'active' else 'inactive' end`),
      platformDb
        .select({
          status: sql<string>`coalesce(${tenants.provisioningStatus}, 'pending')`,
          count: sql<number>`count(*)::int`,
        })
        .from(tenants)
        .where(isNull(tenants.deletedAt))
        .groupBy(sql`coalesce(${tenants.provisioningStatus}, 'pending')`),
    ]);

    const [platformRevenueStats] = await platformDb.$queryRaw`
      WITH platform_invoice_source AS (
        SELECT id, tenant_id, status, due_date, created_at, CAST(NULLIF(total_amount, '') AS NUMERIC) AS amount
        FROM invoices
        WHERE patient_id IS NULL
          AND deleted_at IS NULL
          AND lower(coalesce(status, '')) NOT IN ('void', 'cancelled', 'canceled')
        UNION ALL
        SELECT id, tenant_id, status, due_at::date AS due_date, created_at, total AS amount
        FROM platform_invoices
        WHERE deleted_at IS NULL
          AND lower(coalesce(status, '')) NOT IN ('void', 'cancelled', 'canceled')
      ),
      platform_payments AS (
        SELECT p.id, p.created_at, p.status, CAST(NULLIF(p.amount, '') AS NUMERIC) AS amount
        FROM payments p
        INNER JOIN platform_invoice_source i ON i.id = p.invoice_id
        WHERE p.deleted_at IS NULL
          AND lower(coalesce(p.status, '')) IN ('paid', 'succeeded', 'success', 'completed', 'settled')
      )
      SELECT
        (SELECT count(*) FROM platform_payments)::int AS "paymentCount",
        (SELECT coalesce(sum(amount), 0) FROM platform_payments)::numeric AS "paymentTotal",
        (SELECT coalesce(sum(case when created_at >= ${dayStart} then amount else 0 end), 0) FROM platform_payments)::numeric AS "paymentToday",
        (SELECT coalesce(sum(case when created_at >= ${yesterdayStart} and created_at < ${dayStart} then amount else 0 end), 0) FROM platform_payments)::numeric AS "paymentYesterday",
        (SELECT coalesce(sum(case when created_at >= ${monthStart} then amount else 0 end), 0) FROM platform_payments)::numeric AS "paymentThisMonth",
        (SELECT coalesce(sum(case when created_at >= ${previousMonthStart} and created_at < ${monthStart} then amount else 0 end), 0) FROM platform_payments)::numeric AS "paymentPreviousMonth",
        (SELECT count(*) FROM platform_invoice_source WHERE lower(coalesce(status, '')) IN ('paid', 'succeeded', 'success', 'completed', 'settled'))::int AS "paidInvoiceCount",
        (SELECT coalesce(sum(amount), 0) FROM platform_invoice_source WHERE lower(coalesce(status, '')) IN ('paid', 'succeeded', 'success', 'completed', 'settled'))::numeric AS "invoiceTotal",
        (SELECT coalesce(sum(case when created_at >= ${dayStart} then amount else 0 end), 0) FROM platform_invoice_source WHERE lower(coalesce(status, '')) IN ('paid', 'succeeded', 'success', 'completed', 'settled'))::numeric AS "invoiceToday",
        (SELECT coalesce(sum(case when created_at >= ${yesterdayStart} and created_at < ${dayStart} then amount else 0 end), 0) FROM platform_invoice_source WHERE lower(coalesce(status, '')) IN ('paid', 'succeeded', 'success', 'completed', 'settled'))::numeric AS "invoiceYesterday",
        (SELECT coalesce(sum(case when created_at >= ${monthStart} then amount else 0 end), 0) FROM platform_invoice_source WHERE lower(coalesce(status, '')) IN ('paid', 'succeeded', 'success', 'completed', 'settled'))::numeric AS "invoiceThisMonth",
        (SELECT coalesce(sum(case when created_at >= ${previousMonthStart} and created_at < ${monthStart} then amount else 0 end), 0) FROM platform_invoice_source WHERE lower(coalesce(status, '')) IN ('paid', 'succeeded', 'success', 'completed', 'settled'))::numeric AS "invoicePreviousMonth",
        (SELECT count(*) FROM platform_invoice_source WHERE lower(coalesce(status, '')) NOT IN ('paid', 'succeeded', 'success', 'completed', 'settled', 'void', 'cancelled', 'canceled'))::int AS "openInvoices",
        (SELECT count(*) FROM platform_invoice_source WHERE due_date < current_date AND lower(coalesce(status, '')) NOT IN ('paid', 'succeeded', 'success', 'completed', 'settled', 'void', 'cancelled', 'canceled'))::int AS "overdueInvoices",
        (SELECT coalesce(sum(amount), 0) FROM platform_invoice_source WHERE lower(coalesce(status, '')) NOT IN ('paid', 'succeeded', 'success', 'completed', 'settled', 'void', 'cancelled', 'canceled'))::numeric AS "outstandingRevenue",
        (SELECT coalesce(sum(amount), 0) FROM platform_invoice_source WHERE due_date < current_date AND lower(coalesce(status, '')) NOT IN ('paid', 'succeeded', 'success', 'completed', 'settled', 'void', 'cancelled', 'canceled'))::numeric AS "overdueRevenue"
    `;
    const platformRevenue = selectPlatformRevenue(platformRevenueStats);

    const topHospitals = await platformDb.$queryRaw`
      SELECT
        t.id,
        t.name,
        t.slug,
        t.plan,
        t.is_active AS "isActive",
        COALESCE(p.patient_count, 0)::int AS "patientCount",
        COALESCE(u.staff_count, 0)::int AS "staffCount",
        COALESCE(i.revenue, 0)::numeric AS revenue
      FROM tenants t
      LEFT JOIN (
        SELECT tenant_id, COUNT(*) AS patient_count
        FROM patients
        GROUP BY tenant_id
      ) p ON p.tenant_id = t.id
      LEFT JOIN (
        SELECT tenant_id, COUNT(*) AS staff_count
        FROM users
        GROUP BY tenant_id
      ) u ON u.tenant_id = t.id
      LEFT JOIN (
        SELECT tenant_id, COALESCE(SUM(revenue), 0) AS revenue
        FROM (
          SELECT tenant_id, COALESCE(SUM(CAST(NULLIF(total_amount, '') AS NUMERIC)), 0) AS revenue
          FROM invoices
          WHERE patient_id IS NULL
            AND deleted_at IS NULL
            AND lower(coalesce(status, '')) IN ('paid', 'succeeded', 'success', 'completed', 'settled')
          GROUP BY tenant_id
          UNION ALL
          SELECT tenant_id, COALESCE(SUM(total), 0) AS revenue
          FROM platform_invoices
          WHERE deleted_at IS NULL
            AND lower(coalesce(status, '')) IN ('paid', 'succeeded', 'success', 'completed', 'settled')
          GROUP BY tenant_id
        ) revenue_source
        GROUP BY tenant_id
      ) i ON i.tenant_id = t.id
      ORDER BY COALESCE(i.revenue, 0) DESC, t.created_at DESC
      LIMIT 6
    `;

    const planDistribution = await platformDb
      .select({
        plan: tenants.plan,
        count: sql<number>`count(*)`,
        active: sql<number>`count(case when ${tenants.isActive} = true then 1 end)`,
      })
      .from(tenants)
      .groupBy(tenants.plan);

    const recentAudit = await platformDb
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entity: auditLogs.entity,
        entityId: auditLogs.entityId,
        createdAt: auditLogs.createdAt,
        userName: users.fullName,
        userEmail: users.email,
      })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.userId))
      .orderBy(desc(auditLogs.createdAt))
      .limit(8);

    const recentActivity = await platformDb
      .select({
        id: activityLogs.id,
        action: activityLogs.action,
        resource: activityLogs.resource,
        description: activityLogs.description,
        status: activityLogs.status,
        timestamp: activityLogs.timestamp,
        userName: users.fullName,
        userEmail: users.email,
      })
      .from(activityLogs)
      .leftJoin(users, eq(users.id, activityLogs.userId))
      .where(gte(activityLogs.timestamp, last30Days))
      .orderBy(desc(activityLogs.timestamp))
      .limit(8);

    const revenueTrendRaw = await platformDb.$queryRaw`
      WITH platform_invoice_source AS (
        SELECT id, tenant_id, status, due_date, created_at, CAST(NULLIF(total_amount, '') AS NUMERIC) AS amount
        FROM invoices
        WHERE patient_id IS NULL
          AND deleted_at IS NULL
          AND lower(coalesce(status, '')) NOT IN ('void', 'cancelled', 'canceled')
        UNION ALL
        SELECT id, tenant_id, status, due_at::date AS due_date, created_at, total AS amount
        FROM platform_invoices
        WHERE deleted_at IS NULL
          AND lower(coalesce(status, '')) NOT IN ('void', 'cancelled', 'canceled')
      ),
      platform_payments AS (
        SELECT p.id, p.created_at, CAST(NULLIF(p.amount, '') AS NUMERIC) AS amount
        FROM payments p
        INNER JOIN platform_invoice_source i ON i.id = p.invoice_id
        WHERE p.deleted_at IS NULL
          AND lower(coalesce(p.status, '')) IN ('paid', 'succeeded', 'success', 'completed', 'settled')
      ),
      payment_trend AS (
        SELECT to_char(date_trunc('month', created_at), 'Mon YY') AS month,
               coalesce(sum(amount), 0)::numeric AS revenue
        FROM platform_payments
        WHERE created_at >= ${sixMonthsAgo}
        GROUP BY 1
      ),
      invoice_trend AS (
        SELECT to_char(date_trunc('month', created_at), 'Mon YY') AS month,
               coalesce(sum(amount), 0)::numeric AS revenue
        FROM platform_invoice_source
        WHERE created_at >= ${sixMonthsAgo}
          AND lower(coalesce(status, '')) IN ('paid', 'succeeded', 'success', 'completed', 'settled')
        GROUP BY 1
      )
      SELECT month, revenue, 'payments' AS source FROM payment_trend
      UNION ALL
      SELECT month, revenue, 'invoices' AS source FROM invoice_trend
    `;
    const revenueSource = toNumber(platformRevenueStats?.paymentCount) ? "payments" : "invoices";
    const revenueTrend = fillRevenueTrend(
      trendBuckets,
      (revenueTrendRaw as any[]).filter((row) => row.source === revenueSource)
    );

    const hospitalGrowthRaw = await platformDb
      .select({
        month: sql<string>`to_char(date_trunc('month', ${tenants.createdAt}), 'Mon YY')`,
        hospitals: sql<number>`count(*)::int`,
      })
      .from(tenants)
      .where(gte(tenants.createdAt, sixMonthsAgo))
      .groupBy(sql`date_trunc('month', ${tenants.createdAt})`)
      .orderBy(sql`date_trunc('month', ${tenants.createdAt})`);
    const hospitalGrowth = fillHospitalTrend(trendBuckets, hospitalGrowthRaw);

    const recentHospitals = await platformDb
      .select({
        id: tenants.id,
        name: tenants.name,
        slug: tenants.slug,
        plan: tenants.plan,
        isActive: tenants.isActive,
        provisioningStatus: tenants.provisioningStatus,
        createdAt: tenants.createdAt,
      })
      .from(tenants)
      .where(isNull(tenants.deletedAt))
      .orderBy(desc(tenants.createdAt))
      .limit(6);

    const recentInvoicesRaw = await platformDb.$queryRaw`
      WITH platform_invoice_source AS (
        SELECT id, tenant_id, status, due_date, created_at, invoice_number,
               CAST(NULLIF(total_amount, '') AS NUMERIC) AS amount
        FROM invoices
        WHERE patient_id IS NULL
          AND deleted_at IS NULL
          AND lower(coalesce(status, '')) NOT IN ('void', 'cancelled', 'canceled')
        UNION ALL
        SELECT id, tenant_id, status, due_at::date AS due_date, created_at, invoice_number, total AS amount
        FROM platform_invoices
        WHERE deleted_at IS NULL
          AND lower(coalesce(status, '')) NOT IN ('void', 'cancelled', 'canceled')
      )
      SELECT i.invoice_number AS "invoiceNumber",
             t.name AS "hospitalName",
             i.due_date AS "dueDate",
             i.amount AS "amount",
             i.status AS "status"
      FROM platform_invoice_source i
      LEFT JOIN tenants t ON t.id = i.tenant_id
      ORDER BY i.created_at DESC
      LIMIT 6
    `;
    const recentInvoices = (recentInvoicesRaw as any[]).map((invoice) => ({
      invoiceNumber: String(invoice.invoiceNumber || ""),
      hospitalName: String(invoice.hospitalName || "Unassigned workspace"),
      dueDate: formatDateOnly(invoice.dueDate),
      amount: toNumber(invoice.amount),
      status: String(invoice.status || "pending"),
    }));

    const expiringSubscriptions = await platformDb
      .select({
        id: subscriptions.id,
        tenantId: tenants.id,
        hospitalName: tenants.name,
        slug: tenants.slug,
        planName: subscriptionPlans.name,
        endDate: subscriptions.currentPeriodEnd,
      })
      .from(subscriptions)
      .innerJoin(tenants, eq(tenants.id, subscriptions.tenantId))
      .leftJoin(subscriptionPlans, eq(subscriptionPlans.id, subscriptions.planId))
      .where(
        and(
          sql`lower(coalesce(${subscriptions.status}, '')) = 'active'`,
          gte(subscriptions.currentPeriodEnd, now),
          lte(subscriptions.currentPeriodEnd, thirtyDaysFromNow),
          isNull(subscriptions.deletedAt),
          isNull(tenants.deletedAt)
        )
      )
      .orderBy(asc(subscriptions.currentPeriodEnd))
      .limit(6);

    const memory = process.memoryUsage();
    const memoryUsage = memory.heapTotal ? Math.round((memory.heapUsed / memory.heapTotal) * 100) : 0;
    const memoryUsedMb = Number((memory.heapUsed / 1024 / 1024).toFixed(1));
    const memoryTotalMb = Number((memory.heapTotal / 1024 / 1024).toFixed(1));
    const apiLatency = Date.now() - startedAt;
    const uptimeSeconds = Math.floor(process.uptime());
    const uptimeLabel = formatUptime(uptimeSeconds);
    const failureRate = toNumber(activityStats[0]?.events24h)
      ? Number(((toNumber(activityStats[0]?.failures24h) / toNumber(activityStats[0]?.events24h)) * 100).toFixed(2))
      : 0;
    const databaseHealth = Math.max(0, Math.min(100, 100 - toNumber(securityStats[0]?.critical) * 10 - toNumber(integrationStats[0]?.errors) * 5));
    const activeSessionUsers = toNumber(sessionStats[0]?.activeSessions);
    const activeSessionUsers24h = toNumber(sessionStats[0]?.activeSessions24h);
    const activeActivityUsers24h = toNumber(activityStats[0]?.activeUsers24h);
    const activeAccountUsers = toNumber(userStats[0]?.active);
    const activeUsersDisplay = activeSessionUsers24h || activeSessionUsers || activeActivityUsers24h || activeAccountUsers;
    const criticalSecurityEvents = toNumber(securityStats[0]?.critical);
    const integrationErrors = toNumber(integrationStats[0]?.errors);
    const overdueInvoices = toNumber(platformRevenueStats?.overdueInvoices);
    const systemStatus =
      criticalSecurityEvents > 0 || integrationErrors > 0
        ? "error"
        : overdueInvoices > 0 || failureRate > 1
          ? "warning"
          : "healthy";

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      metrics: {
        hospitals: {
          total: toNumber(tenantStats[0]?.total),
          active: toNumber(tenantStats[0]?.active),
          inactive: toNumber(tenantStats[0]?.inactive),
          trend: percentChange(toNumber(tenantStats[0]?.newThisMonth), toNumber(tenantStats[0]?.newPreviousMonth)),
        },
        patients: {
          total: toNumber(patientStats[0]?.total),
          trend: percentChange(toNumber(patientStats[0]?.newThisMonth), toNumber(patientStats[0]?.newPreviousMonth)),
        },
        users: {
          total: toNumber(userStats[0]?.total),
          active: activeAccountUsers,
          active24h: activeUsersDisplay,
          activeSessions: activeSessionUsers,
          activeFromActivity24h: activeActivityUsers24h,
        },
        revenue: {
          total: platformRevenue.total,
          today: platformRevenue.today,
          thisMonth: platformRevenue.thisMonth,
          trend: percentChange(platformRevenue.thisMonth, platformRevenue.previousMonth),
          transactionCount: platformRevenue.transactionCount,
          source: platformRevenue.source,
        },
        appointments: {
          today: toNumber(appointmentStats[0]?.today),
          completedToday: toNumber(appointmentStats[0]?.completedToday),
          trend: percentChange(toNumber(appointmentStats[0]?.today), toNumber(appointmentStats[0]?.yesterday)),
        },
        invoices: {
          open: toNumber(platformRevenueStats?.openInvoices),
          overdue: overdueInvoices,
          outstandingRevenue: toNumber(platformRevenueStats?.outstandingRevenue),
          overdueRevenue: toNumber(platformRevenueStats?.overdueRevenue),
        },
        risk: {
          unresolvedSecurityEvents: toNumber(securityStats[0]?.unresolved),
          criticalSecurityEvents: toNumber(securityStats[0]?.critical),
          openFeedback: toNumber(feedbackStats[0]?.open),
          urgentFeedback: toNumber(feedbackStats[0]?.urgent),
          integrationErrors: toNumber(integrationStats[0]?.errors),
        },
        platform: {
          uptime: uptimeSeconds,
          uptimeLabel,
          apiLatency,
          memoryUsage,
          memoryUsedMb,
          memoryTotalMb,
          databaseHealth,
          failureRate,
          eventVolume24h: toNumber(activityStats[0]?.events24h),
          integrationsActive: toNumber(integrationStats[0]?.active),
          integrationsTotal: toNumber(integrationStats[0]?.total),
          rolesTotal: toNumber(roleStats[0]?.total),
          enabledModules: toNumber(enabledModuleStats[0]?.total),
          platformAdmins: toNumber(platformAdminStats[0]?.total),
          activeSubscriptions: toNumber(activeSubscriptionStats[0]?.total),
        },
        systemStatus,
      },
      revenueTrend,
      hospitalGrowth,
      recentHospitals: recentHospitals.map((hospital) => ({
        ...hospital,
        isActive: Boolean(hospital.isActive),
        createdAt: hospital.createdAt ? new Date(hospital.createdAt).toISOString() : new Date().toISOString(),
      })),
      recentInvoices,
      expiringSubscriptions: expiringSubscriptions.map((subscription) => ({
        id: subscription.id,
        tenantId: subscription.tenantId,
        hospitalName: subscription.hospitalName,
        slug: subscription.slug,
        planName: subscription.planName || "Unassigned",
        endDate: subscription.endDate ? new Date(subscription.endDate).toISOString() : "",
      })),
      lifecycleDistribution: lifecycleDistribution.map((item) => ({
        status: item.status,
        count: toNumber(item.count),
      })),
      provisioningDistribution: provisioningDistribution.map((item) => ({
        status: item.status,
        count: toNumber(item.count),
      })),
      topHospitals: (topHospitals as any[]).map((tenant) => ({
        ...tenant,
        patientCount: toNumber(tenant.patientCount),
        staffCount: toNumber(tenant.staffCount),
        revenue: toNumber(tenant.revenue),
      })),
      planDistribution: planDistribution.map((plan) => ({
        plan: plan.plan || "Unassigned",
        count: toNumber(plan.count),
        active: toNumber(plan.active),
      })),
      recentActivity: recentActivity.map((item) => ({
        id: item.id,
        action: item.description || item.action,
        actor: item.userName || item.userEmail || "System",
        resource: item.resource || "platform",
        status: item.status || "success",
        timestamp: item.timestamp ? new Date(item.timestamp).toISOString() : new Date().toISOString(),
      })),
      recentAudit: recentAudit.map((item) => ({
        id: item.id,
        action: item.action || "audit.event",
        entity: item.entity || "system",
        entityId: item.entityId,
        actor: item.userName || item.userEmail || "System",
        timestamp: item.createdAt ? new Date(item.createdAt).toISOString() : new Date().toISOString(),
      })),
      systemHealth: [
        { name: "API Gateway", status: apiLatency > 250 ? "degraded" : "operational", value: `${apiLatency}ms`, score: Math.max(0, 100 - apiLatency / 5) },
        { name: "Database", status: databaseHealth < 90 ? "attention" : "operational", value: `${databaseHealth}%`, score: databaseHealth },
        { name: "Memory", status: memoryUsage > 85 ? "degraded" : "operational", value: `${memoryUsage}%`, score: Math.max(0, 100 - memoryUsage) },
        { name: "Integrations", status: toNumber(integrationStats[0]?.errors) ? "attention" : "operational", value: `${toNumber(integrationStats[0]?.active)}/${toNumber(integrationStats[0]?.total)} active`, score: toNumber(integrationStats[0]?.total) ? (toNumber(integrationStats[0]?.active) / toNumber(integrationStats[0]?.total)) * 100 : 100 },
      ],
    });
  } catch (error) {
    console.error("[super-admin dashboard]", error);
    return NextResponse.json({ error: "Failed to load super admin dashboard" }, { status: 500 });
  }
}
