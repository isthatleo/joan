"use client";

import Link from "next/link";
import { DashboardGreeting } from "@/components/DashboardGreeting";
import { useEffect, useMemo, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Progress,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import {
  DashboardDistributionList,
  DashboardEmptyState,
  DashboardKpiCard,
  DashboardMiniBarChart,
  DashboardStatusBadge,
} from "@/components/zyraos-dashboard";
import type {
  DashboardDistributionItem,
  DashboardTrendPoint,
} from "@/components/zyraos-dashboard";
import { cn } from "@/lib/utils";
import {
  Activity,
  ArrowUpRight,
  Building2,
  ChevronRight,
  DollarSign,
  Layers,
  RefreshCw,
  ServerCog,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Users,
} from "lucide-react";

const SUPER_ADMIN_DASHBOARD_CACHE_KEY = "joan:super-admin-dashboard:v1";

type DashboardPayload = {
  generatedAt: string;
  metrics: {
    hospitals: { total: number; active: number; inactive: number; trend: number };
    patients: { total: number; trend: number };
    users: {
      total: number;
      active: number;
      active24h: number;
      activeSessions: number;
      activeFromActivity24h: number;
    };
    revenue: {
      total: number;
      today: number;
      thisMonth: number;
      trend: number;
      transactionCount: number;
      source: string;
    };
    appointments: { today: number; completedToday: number; trend: number };
    invoices: {
      open: number;
      overdue: number;
      outstandingRevenue: number;
      overdueRevenue: number;
    };
    risk: {
      unresolvedSecurityEvents: number;
      criticalSecurityEvents: number;
      openFeedback: number;
      urgentFeedback: number;
      integrationErrors: number;
    };
    platform: {
      uptime: number;
      uptimeLabel: string;
      apiLatency: number;
      memoryUsage: number;
      memoryUsedMb: number;
      memoryTotalMb: number;
      databaseHealth: number;
      failureRate: number;
      eventVolume24h: number;
      integrationsActive: number;
      integrationsTotal: number;
      rolesTotal: number;
      enabledModules: number;
      platformAdmins: number;
      activeSubscriptions: number;
    };
    systemStatus: "healthy" | "warning" | "error";
  };
  revenueTrend: DashboardTrendPoint[];
  hospitalGrowth: DashboardTrendPoint[];
  recentHospitals: Array<{
    id: string;
    name: string;
    slug: string;
    plan: string;
    isActive: boolean;
    provisioningStatus: string | null;
    createdAt: string;
  }>;
  recentInvoices: Array<{
    invoiceNumber: string;
    hospitalName: string;
    dueDate: string;
    amount: number;
    status: string;
  }>;
  expiringSubscriptions: Array<{
    id: string;
    tenantId: string;
    hospitalName: string;
    slug: string;
    planName: string;
    endDate: string;
  }>;
  lifecycleDistribution: Array<{ status: string; count: number }>;
  provisioningDistribution: Array<{ status: string; count: number }>;
  topHospitals: Array<{
    id: string;
    name: string;
    slug: string;
    plan: string;
    isActive: boolean | null;
    patientCount: number;
    staffCount: number;
    revenue: number;
  }>;
  planDistribution: Array<{ plan: string; count: number; active: number }>;
  recentActivity: Array<{
    id: string;
    action: string;
    actor: string;
    resource: string;
    status: string;
    timestamp: string;
  }>;
  recentAudit: Array<{
    id: string;
    action: string;
    entity: string;
    entityId: string | null;
    actor: string;
    timestamp: string;
  }>;
  systemHealth: Array<{ name: string; status: string; value: string; score: number }>;
};

const emptyDashboardData: DashboardPayload = {
  generatedAt: "",
  metrics: {
    hospitals: { total: 0, active: 0, inactive: 0, trend: 0 },
    patients: { total: 0, trend: 0 },
    users: {
      total: 0,
      active: 0,
      active24h: 0,
      activeSessions: 0,
      activeFromActivity24h: 0,
    },
    revenue: {
      total: 0,
      today: 0,
      thisMonth: 0,
      trend: 0,
      transactionCount: 0,
      source: "paid_invoices",
    },
    appointments: { today: 0, completedToday: 0, trend: 0 },
    invoices: { open: 0, overdue: 0, outstandingRevenue: 0, overdueRevenue: 0 },
    risk: {
      unresolvedSecurityEvents: 0,
      criticalSecurityEvents: 0,
      openFeedback: 0,
      urgentFeedback: 0,
      integrationErrors: 0,
    },
    platform: {
      uptime: 0,
      uptimeLabel: "0m",
      apiLatency: 0,
      memoryUsage: 0,
      memoryUsedMb: 0,
      memoryTotalMb: 0,
      databaseHealth: 100,
      failureRate: 0,
      eventVolume24h: 0,
      integrationsActive: 0,
      integrationsTotal: 0,
      rolesTotal: 0,
      enabledModules: 0,
      platformAdmins: 0,
      activeSubscriptions: 0,
    },
    systemStatus: "healthy",
  },
  revenueTrend: [],
  hospitalGrowth: [],
  recentHospitals: [],
  recentInvoices: [],
  expiringSubscriptions: [],
  lifecycleDistribution: [],
  provisioningDistribution: [],
  topHospitals: [],
  planDistribution: [],
  recentActivity: [],
  recentAudit: [],
  systemHealth: [],
};

const money = new Intl.NumberFormat(undefined, {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

const compact = new Intl.NumberFormat(undefined, {
  notation: "compact",
  maximumFractionDigits: 1,
});

function percentageChange(current: number, previous: number) {
  if (!previous && current) return 100;
  if (!previous) return 0;
  return Math.round(((current - previous) / previous) * 100);
}

function formatTimestamp(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(date);
}

function formatDateOnly(value?: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

function mergePayload(result: any): DashboardPayload {
  return {
    ...emptyDashboardData,
    ...result,
    generatedAt: result?.generatedAt || "",
    metrics: {
      ...emptyDashboardData.metrics,
      ...(result?.metrics || {}),
      hospitals: {
        ...emptyDashboardData.metrics.hospitals,
        ...(result?.metrics?.hospitals || {}),
      },
      patients: { ...emptyDashboardData.metrics.patients, ...(result?.metrics?.patients || {}) },
      users: { ...emptyDashboardData.metrics.users, ...(result?.metrics?.users || {}) },
      revenue: { ...emptyDashboardData.metrics.revenue, ...(result?.metrics?.revenue || {}) },
      appointments: {
        ...emptyDashboardData.metrics.appointments,
        ...(result?.metrics?.appointments || {}),
      },
      invoices: { ...emptyDashboardData.metrics.invoices, ...(result?.metrics?.invoices || {}) },
      risk: { ...emptyDashboardData.metrics.risk, ...(result?.metrics?.risk || {}) },
      platform: { ...emptyDashboardData.metrics.platform, ...(result?.metrics?.platform || {}) },
      systemStatus: result?.metrics?.systemStatus || "healthy",
    },
    revenueTrend: result?.revenueTrend || [],
    hospitalGrowth: result?.hospitalGrowth || [],
    recentHospitals: result?.recentHospitals || [],
    recentInvoices: result?.recentInvoices || [],
    expiringSubscriptions: result?.expiringSubscriptions || [],
    lifecycleDistribution: result?.lifecycleDistribution || [],
    provisioningDistribution: result?.provisioningDistribution || [],
    topHospitals: result?.topHospitals || [],
    planDistribution: result?.planDistribution || [],
    recentActivity: result?.recentActivity || [],
    recentAudit: result?.recentAudit || [],
    systemHealth: result?.systemHealth || [],
  };
}

export default function SuperAdminDashboard() {
  const [data, setData] = useState<DashboardPayload>(emptyDashboardData);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadDashboard(refresh = false) {
    if (refresh) setIsRefreshing(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15000);

    try {
      const response = await fetch("/api/super-admin/dashboard", {
        cache: "no-store",
        credentials: "include",
        signal: controller.signal,
      });
      let result: any = {};
      try {
        result = await response.json();
      } catch {
        result = { error: response.statusText || "Invalid server response" };
      }
      if (!response.ok) {
        throw new Error(
          result?.error || result?.errorMessage || response.statusText || `Server returned ${response.status}`
        );
      }
      const nextData = mergePayload(result);
      setData(nextData);
      window.sessionStorage.setItem(SUPER_ADMIN_DASHBOARD_CACHE_KEY, JSON.stringify(nextData));
      setError(null);
    } catch (caught) {
      let friendly = "Failed to load dashboard data";
      if (caught instanceof DOMException && caught.name === "AbortError") {
        friendly = "Dashboard data request timed out. Check the database connection and try again.";
      } else if (caught instanceof Error) {
        friendly = caught.message || friendly;
      }
      setError(friendly);
    } finally {
      window.clearTimeout(timeoutId);
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }

  useEffect(() => {
    try {
      const cached = window.sessionStorage.getItem(SUPER_ADMIN_DASHBOARD_CACHE_KEY);
      if (cached) {
        setData(mergePayload(JSON.parse(cached)));
        setIsLoading(false);
      }
    } catch {}
    void loadDashboard();
  }, []);

  const stats = data.metrics;
  const activationRate = stats.hospitals.total
    ? Math.round((stats.hospitals.active / stats.hospitals.total) * 100)
    : 0;
  const billingRiskScore = Math.min(
    100,
    (stats.invoices.open + stats.invoices.overdue * 2) * 8 + data.expiringSubscriptions.length * 6
  );

  const statusLabel =
    stats.systemStatus === "healthy"
      ? "Healthy"
      : stats.systemStatus === "warning"
        ? "Needs Review"
        : "Error";

  const planItems: DashboardDistributionItem[] = data.planDistribution.map((plan) => ({
    label: plan.plan,
    count: plan.count,
    detail: `${plan.count} workspaces / ${plan.active} active`,
  }));
  const lifecycleItems: DashboardDistributionItem[] = data.lifecycleDistribution.map((item) => ({
    label: item.status,
    count: item.count,
  }));

  const alerts = useMemo(() => {
    const items: Array<{
      severity: "critical" | "warning" | "info";
      title: string;
      description: string;
      href: string;
    }> = [];
    if (stats.risk.criticalSecurityEvents || stats.risk.integrationErrors) {
      items.push({
        severity: "critical",
        title: "Platform risks require review",
        description: `${stats.risk.criticalSecurityEvents} critical security events, ${stats.risk.integrationErrors} integration errors`,
        href: "/super-admin/system-health",
      });
    }
    if (stats.invoices.overdue) {
      items.push({
        severity: "warning",
        title: `${stats.invoices.overdue} overdue platform invoices`,
        description: `${money.format(stats.invoices.overdueRevenue)} is past due across all workspaces.`,
        href: "/super-admin/billing",
      });
    }
    if (data.expiringSubscriptions.length) {
      items.push({
        severity: "warning",
        title: `${data.expiringSubscriptions.length} subscriptions expiring soon`,
        description: "Workspace subscriptions end within the next 30 days.",
        href: "/tenants",
      });
    }
    if (stats.hospitals.inactive) {
      items.push({
        severity: "info",
        title: `${stats.hospitals.inactive} inactive workspaces`,
        description: "Provisioned workspaces are currently paused or archived.",
        href: "/super-admin/hospitals",
      });
    }
    return items;
  }, [
    data.expiringSubscriptions.length,
    stats.hospitals.inactive,
    stats.invoices.overdue,
    stats.invoices.overdueRevenue,
    stats.risk.criticalSecurityEvents,
    stats.risk.integrationErrors,
  ]);

  return (
    <div className="flex flex-col gap-6">
      <DashboardGreeting roleLabel="Super Admin" />

      <div className="rounded-3xl border bg-card/85 p-6 shadow-sm backdrop-blur">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              {data.generatedAt ? (
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  </span>
                  Synced {formatTimestamp(data.generatedAt)}
                </span>
              ) : null}
            </div>
            <h1 className="mt-3 text-3xl font-bold tracking-tight">Master Dashboard</h1>
            <p className="mt-2 text-muted-foreground">
              Overview of all workspaces, billing health, subscriptions, platform operations, and
              system metrics.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => void loadDashboard(true)}
              disabled={isRefreshing}
            >
              <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} />
              {isRefreshing ? "Refreshing…" : "Refresh"}
            </Button>
            <Button asChild>
              <Link href="/super-admin/hospitals">
                <Building2 className="h-4 w-4" />
                Manage Hospitals
              </Link>
            </Button>
          </div>
        </div>
        {error ? (
          <div className="mt-4 rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
            {error}
          </div>
        ) : null}
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <DashboardKpiCard
          title="Total Workspaces"
          value={stats.hospitals.total}
          description={`${stats.hospitals.active} active, ${stats.hospitals.inactive} inactive`}
          icon={Building2}
          trend={{
            value: Math.abs(stats.hospitals.trend),
            isPositive: stats.hospitals.trend >= 0,
            label: "vs last month",
          }}
          isLoading={isLoading}
        />
        <DashboardKpiCard
          title="Active Workspaces"
          value={stats.hospitals.active}
          description={`${activationRate}% activation rate`}
          icon={Activity}
          trend={{ value: activationRate, isPositive: activationRate >= 80, label: "active" }}
          isLoading={isLoading}
        />
        <DashboardKpiCard
          title="Monthly Revenue"
          value={money.format(stats.revenue.thisMonth)}
          description={`Estimated MRR from ${stats.platform.activeSubscriptions} active subscriptions`}
          icon={DollarSign}
          trend={{
            value: Math.abs(stats.revenue.trend),
            isPositive: stats.revenue.trend >= 0,
            label: "vs last month",
          }}
          isLoading={isLoading}
        />
        <DashboardKpiCard
          title="System Status"
          value={statusLabel}
          description={`${stats.invoices.overdue} overdue invoices, ${data.expiringSubscriptions.length} renewals`}
          icon={ServerCog}
          isLoading={isLoading}
        />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card className="bg-card/85 backdrop-blur">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <DollarSign className="h-4 w-4 text-primary" />
              Billing Exposure
            </CardTitle>
            <CardDescription>Pending and overdue invoices.</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-16 w-full" />
            ) : (
              <>
                <div className="text-2xl font-semibold tabular-nums">
                  {money.format(stats.invoices.outstandingRevenue)}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {stats.invoices.open} open, {stats.invoices.overdue} overdue
                </p>
                <Progress value={billingRiskScore} className="mt-4 h-2" />
              </>
            )}
          </CardContent>
        </Card>
        <Card className="bg-card/85 backdrop-blur">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-primary" />
              Paid Revenue
            </CardTitle>
            <CardDescription>Collected platform invoice revenue.</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-16 w-full" />
            ) : (
              <>
                <div className="text-2xl font-semibold tabular-nums">
                  {money.format(stats.revenue.total)}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {stats.revenue.transactionCount.toLocaleString()} transactions from{" "}
                  {stats.revenue.source.replaceAll("_", " ")}
                </p>
              </>
            )}
          </CardContent>
        </Card>
        <Card className="bg-card/85 backdrop-blur">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Layers className="h-4 w-4 text-primary" />
              Enabled Modules
            </CardTitle>
            <CardDescription>Active workspace module assignments.</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-16 w-full" />
            ) : (
              <>
                <div className="text-2xl font-semibold tabular-nums">
                  {stats.platform.enabledModules}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Across all provisioned workspaces
                </p>
              </>
            )}
          </CardContent>
        </Card>
        <Card className="bg-card/85 backdrop-blur">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="h-4 w-4 text-primary" />
              Platform Admins
            </CardTitle>
            <CardDescription>Super admin control accounts.</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-16 w-full" />
            ) : (
              <>
                <div className="text-2xl font-semibold tabular-nums">
                  {stats.platform.platformAdmins}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Accounts with platform-level access
                </p>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.5fr_0.9fr]">
        <Tabs defaultValue="revenue" className="space-y-4">
          <TabsList className="rounded-full bg-muted/70 p-1">
            <TabsTrigger
              value="revenue"
              className="rounded-full data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              Revenue
            </TabsTrigger>
            <TabsTrigger
              value="growth"
              className="rounded-full data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              Growth
            </TabsTrigger>
            <TabsTrigger
              value="plans"
              className="rounded-full data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              Plans
            </TabsTrigger>
          </TabsList>
          <TabsContent value="revenue" className="mt-0">
            <Card>
              <CardHeader>
                <CardTitle>Revenue Trend</CardTitle>
                <CardDescription>
                  Collected platform revenue by issue month.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {isLoading ? (
                  <Skeleton className="h-56 w-full rounded-2xl" />
                ) : (
                  <DashboardMiniBarChart
                    data={data.revenueTrend}
                    valueKey="revenue"
                    label="Revenue"
                    formatValue={(value) => money.format(value)}
                  />
                )}
              </CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="growth" className="mt-0">
            <Card>
              <CardHeader>
                <CardTitle>Workspace Provisioning Trend</CardTitle>
                <CardDescription>New workspaces created over the last six months.</CardDescription>
              </CardHeader>
              <CardContent>
                {isLoading ? (
                  <Skeleton className="h-56 w-full rounded-2xl" />
                ) : (
                  <DashboardMiniBarChart
                    data={data.hospitalGrowth}
                    valueKey="hospitals"
                    label="Workspace growth"
                  />
                )}
              </CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="plans" className="mt-0">
            <Card>
              <CardHeader>
                <CardTitle>Subscription Plan Mix</CardTitle>
                <CardDescription>Workspaces grouped by subscription plan.</CardDescription>
              </CardHeader>
              <CardContent>
                {isLoading ? (
                  <Skeleton className="h-56 w-full rounded-2xl" />
                ) : (
                  <DashboardDistributionList items={planItems} />
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-primary" />
              Operational Alerts
            </CardTitle>
            <CardDescription>
              Live issues generated from billing, subscriptions, workspaces, and audit logs.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {isLoading ? (
              [1, 2, 3].map((item) => (
                <Skeleton key={item} className="h-20 w-full rounded-2xl" />
              ))
            ) : alerts.length ? (
              alerts.map((alert) => (
                <Link
                  key={`${alert.severity}-${alert.title}`}
                  href={alert.href}
                  className="block rounded-2xl border bg-muted/20 p-4 transition-colors hover:bg-muted/50"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Badge
                        variant={
                          alert.severity === "critical"
                            ? "destructive"
                            : alert.severity === "warning"
                              ? "secondary"
                              : "outline"
                        }
                        className="mb-2 capitalize"
                      >
                        {alert.severity}
                      </Badge>
                      <p className="font-medium">{alert.title}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{alert.description}</p>
                    </div>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </div>
                </Link>
              ))
            ) : (
              <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-700 dark:text-emerald-300">
                No operational alerts. Platform indicators are healthy.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Workspace Plan Distribution</CardTitle>
            <CardDescription>Commercial plans across the platform.</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-52 w-full rounded-2xl" />
            ) : (
              <DashboardDistributionList items={planItems} />
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Workspace Status Distribution</CardTitle>
            <CardDescription>Lifecycle state of all provisioned workspaces.</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-52 w-full rounded-2xl" />
            ) : (
              <DashboardDistributionList items={lifecycleItems} />
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <CardTitle>Recent Workspace Provisioning</CardTitle>
              <CardDescription>Latest workspaces provisioned in the system.</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/super-admin/hospitals">
                View All <ChevronRight className="ml-1 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((item) => (
                <Skeleton key={item} className="h-12 w-full" />
              ))}
            </div>
          ) : data.recentHospitals.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Workspace Name</TableHead>
                  <TableHead>Slug</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.recentHospitals.map((hospital) => (
                  <TableRow key={hospital.id}>
                    <TableCell className="font-medium">{hospital.name}</TableCell>
                    <TableCell className="text-muted-foreground">{hospital.slug}</TableCell>
                    <TableCell className="capitalize">{hospital.plan.replaceAll("_", " ")}</TableCell>
                    <TableCell>
                      <DashboardStatusBadge status={hospital.isActive ? "active" : "inactive"} />
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {formatDateOnly(hospital.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button asChild variant="ghost" size="sm">
                        <Link href={`/tenants/${hospital.slug}`}>Manage</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <DashboardEmptyState label="No workspaces have been provisioned yet." />
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-4">
              <div>
                <CardTitle>Recent Invoices</CardTitle>
                <CardDescription>Latest platform billing records.</CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/super-admin/billing">
                  Billing <ChevronRight className="ml-1 h-4 w-4" />
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((item) => (
                  <Skeleton key={item} className="h-12 w-full" />
                ))}
              </div>
            ) : data.recentInvoices.length ? (
              <div className="space-y-3">
                {data.recentInvoices.map((invoice) => (
                  <div
                    key={invoice.invoiceNumber}
                    className="flex items-center justify-between gap-4 rounded-2xl border p-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{invoice.invoiceNumber}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {invoice.hospitalName} / due {invoice.dueDate || "—"}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-semibold tabular-nums">{money.format(invoice.amount)}</p>
                      <DashboardStatusBadge status={invoice.status} />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <DashboardEmptyState label="No platform invoices found." />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Expiring Subscriptions</CardTitle>
            <CardDescription>Active subscriptions ending within the next 30 days.</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="space-y-3">
                {[1, 2, 3].map((item) => (
                  <Skeleton key={item} className="h-12 w-full" />
                ))}
              </div>
            ) : data.expiringSubscriptions.length ? (
              <div className="space-y-3">
                {data.expiringSubscriptions.map((subscription) => (
                  <Link
                    key={subscription.id}
                    href={`/tenants/${subscription.slug}`}
                    className="flex items-center justify-between gap-4 rounded-2xl border p-4 transition-colors hover:bg-muted/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{subscription.hospitalName}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {subscription.planName} / {subscription.slug}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-medium tabular-nums">
                        {formatDateOnly(subscription.endDate)}
                      </p>
                      <Badge variant="outline">Scheduled</Badge>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <DashboardEmptyState label="No subscriptions expire in the next 30 days." />
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-4">
            <div>
              <CardTitle>Recent Platform Activity</CardTitle>
              <CardDescription>Latest events from the platform control center.</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/super-admin/audit">
                Activity Log <ChevronRight className="ml-1 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((item) => (
                <Skeleton key={item} className="h-12 w-full" />
              ))}
            </div>
          ) : data.recentActivity.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Action</TableHead>
                  <TableHead>Resource</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Time</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.recentActivity.map((activity) => (
                  <TableRow key={activity.id}>
                    <TableCell className="font-medium">{activity.action}</TableCell>
                    <TableCell className="capitalize text-muted-foreground">
                      {activity.resource}
                    </TableCell>
                    <TableCell>{activity.actor}</TableCell>
                    <TableCell>
                      <DashboardStatusBadge status={activity.status} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {formatTimestamp(activity.timestamp)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <DashboardEmptyState label="No platform activity has been recorded yet." />
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-2">
          <ShieldCheck className="h-3.5 w-3.5" />
          Read-only platform oversight. Workspace clinical data stays tenant-scoped.
        </span>
        <span>
          {compact.format(stats.platform.eventVolume24h)} events / 24h · Last refreshed{" "}
          {formatTimestamp(data.generatedAt)}
        </span>
      </div>
    </div>
  );
}
