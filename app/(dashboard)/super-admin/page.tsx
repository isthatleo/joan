"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Building2,
  ChevronRight,
  CreditCard,
  DollarSign,
  FileText,
  Layers,
  RefreshCw,
  ServerCog,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Users,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DashboardKpiCard, DashboardDistributionList, DashboardEmptyState, DashboardStatusBadge, DashboardMiniBarChart } from "@/components/zyraos-dashboard";
import type { DashboardDistributionItem, DashboardTrendPoint } from "@/components/zyraos-dashboard";
import { cn } from "@/lib/utils";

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

  const loadDashboardData = async (refresh = false) => {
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
      } catch (parseErr) {
        result = { error: response.statusText || "Invalid server response" };
      }
      if (!response.ok || result.error) {
        throw new Error(result.error || `HTTP ${response.status}`);
      }
      setData(mergePayload(result));
      setError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError("Request timed out. The server took too long to respond.");
      } else {
        setError(err instanceof Error ? err.message : "Failed to load dashboard");
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
    const interval = window.setInterval(() => loadDashboardData(), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const m = data.metrics;
  const systemStatusColor = m.systemStatus === "healthy" ? "emerald" : m.systemStatus === "warning" ? "amber" : "red";

  const hospitalLifecycleItems: DashboardDistributionItem[] = data.lifecycleDistribution.map((item) => ({
    label: item.status.charAt(0).toUpperCase() + item.status.slice(1),
    count: item.count,
  }));

  const provisioningItems: DashboardDistributionItem[] = data.provisioningDistribution.map((item) => ({
    label: item.status.charAt(0).toUpperCase() + item.status.slice(1),
    count: item.count,
  }));

  const planItems: DashboardDistributionItem[] = data.planDistribution.map((item) => ({
    label: item.plan,
    count: item.count,
    detail: `${item.active} active`,
  }));

  return (
    <div className="min-h-screen bg-background">
      {/* Background glow pattern - Zyraos style */}
      <div className="fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,var(--primary)/0.08,transparent_60%)] dark:bg-[radial-gradient(ellipse_at_top,var(--primary)/0.05,transparent_60%)]" />
      <div className="fixed inset-0 -z-10 opacity-10 [background-image:linear-gradient(to_right,rgba(255,255,255,.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,.06)_1px,transparent_1px)] [background-size:48px_48px]" />

      <div className="space-y-8 lg:space-y-10 p-4 lg:p-6">
        {/* Page Header - Zyraos style */}
        <section className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="h-1 w-full bg-gradient-to-r from-primary via-primary/60 to-transparent" />
          <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-5 sm:px-6">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary-foreground/80">
                PLATFORM OPERATIONS
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                Master Dashboard
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                Platform-wide hospital management, billing, analytics, and system health overview.
              </p>
              <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
                <div className="flex items-baseline gap-2">
                  <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">Last sync</dt>
                  <dd className="font-mono text-xs font-medium tabular-nums text-foreground">
                    {data.generatedAt ? new Date(data.generatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}
                  </dd>
                </div>
                <div className="flex items-baseline gap-2">
                  <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">System</dt>
                  <dd className="font-mono text-xs font-medium tabular-nums text-foreground">
                    <DashboardStatusBadge status={m.systemStatus as "healthy" | "warning" | "error"} />
                  </dd>
                </div>
                <div className="flex items-baseline gap-2">
                  <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">Uptime</dt>
                  <dd className="font-mono text-xs font-medium tabular-nums text-foreground">{m.platform.uptimeLabel}</dd>
                </div>
              </dl>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => loadDashboardData(true)} disabled={isRefreshing}>
                <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} />
                Refresh
              </Button>
              <Link href="/super-admin/hospitals">
                <Button size="sm">
                  <Building2 className="h-4 w-4 mr-1.5" />
                  Hospitals
                </Button>
              </Link>
            </div>
          </div>
        </section>

        {/* KPI Grid - Zyraos style */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
          <DashboardKpiCard
            title="Total Hospitals"
            value={m.hospitals.total}
            description="Across the platform"
            icon={Building2}
            trend={m.hospitals.trend !== 0 ? { value: Math.abs(m.hospitals.trend), isPositive: m.hospitals.trend > 0, label: "vs last month" } : undefined}
          />
          <DashboardKpiCard
            title="Active Hospitals"
            value={m.hospitals.active}
            description="Currently operational"
            icon={ShieldCheck}
            trend={undefined}
            isLoading={false}
          />
          <DashboardKpiCard
            title="Total Revenue"
            value={money.format(m.revenue.total)}
            description="All-time platform revenue"
            icon={DollarSign}
            trend={m.revenue.trend !== 0 ? { value: Math.abs(m.revenue.trend), isPositive: m.revenue.trend > 0, label: "vs last period" } : undefined}
          />
          <DashboardKpiCard
            title="This Month"
            value={money.format(m.revenue.thisMonth)}
            description="Current period revenue"
            icon={CreditCard}
            trend={undefined}
          />
          <DashboardKpiCard
            title="Active Users (24h)"
            value={compact.format(m.users.active24h)}
            description="Unique active sessions"
            icon={Users}
            trend={undefined}
          />
          <DashboardKpiCard
            title="Active Subscriptions"
            value={m.platform.activeSubscriptions}
            description="Recurring revenue bases"
            icon={Layers}
            trend={undefined}
          />
        </div>

        {/* Charts Row */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Revenue Trend */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-medium">Revenue Trend</CardTitle>
                <Badge variant="secondary" className="text-[10px]">{m.revenue.source.replace("_", " ")}</Badge>
              </div>
            </CardHeader>
            <CardContent>
              <DashboardMiniBarChart
                data={data.revenueTrend}
                valueKey="revenue"
                label="Revenue"
                formatValue={(v) => new Intl.NumberFormat(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(v)}
              />
            </CardContent>
          </Card>

          {/* Hospital Growth */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-medium">Hospital Growth</CardTitle>
            </CardHeader>
            <CardContent>
              <DashboardMiniBarChart
                data={data.hospitalGrowth}
                valueKey="schools"
                label="New Hospitals"
              />
            </CardContent>
          </Card>
        </div>

        {/* Distribution Lists */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-medium">Hospital Lifecycle</CardTitle>
            </CardHeader>
            <CardContent>
              <DashboardDistributionList items={hospitalLifecycleItems} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-medium">Provisioning Status</CardTitle>
            </CardHeader>
            <CardContent>
              <DashboardDistributionList items={provisioningItems} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-medium">Plan Distribution</CardTitle>
            </CardHeader>
            <CardContent>
              <DashboardDistributionList items={planItems} />
            </CardContent>
          </Card>
        </div>

        {/* Top Hospitals & Recent Activity */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Top Hospitals by Revenue */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-medium">Top Hospitals by Revenue</CardTitle>
                <Link href="/super-admin/hospitals" className="text-xs font-medium text-primary hover:underline">
                  View all
                </Link>
              </div>
            </CardHeader>
            <CardContent>
              {data.topHospitals.length === 0 ? (
                <DashboardEmptyState label="No hospital revenue data yet." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[40%]">Hospital</TableHead>
                      <TableHead className="text-right">Patients</TableHead>
                      <TableHead className="text-right">Staff</TableHead>
                      <TableHead className="text-right">Revenue</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.topHospitals.slice(0, 8).map((h) => (
                      <TableRow key={h.id} className="hover:bg-muted/50">
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                              <Building2 className="h-4 w-4" />
                            </div>
                            <div>
                              <p className="font-medium text-sm">{h.name}</p>
                              <p className="text-[11px] text-muted-foreground">{h.slug}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-sm">{compact.format(h.patientCount)}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-sm">{compact.format(h.staffCount)}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-sm font-medium">{money.format(h.revenue)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>

          {/* Recent Activity */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-medium">Recent Platform Activity</CardTitle>
                <Link href="/super-admin/activity" className="text-xs font-medium text-primary hover:underline">
                  View all
                </Link>
              </div>
            </CardHeader>
            <CardContent>
              {data.recentActivity.length === 0 ? (
                <DashboardEmptyState label="No recent activity." />
              ) : (
                <div className="space-y-3">
                  {data.recentActivity.slice(0, 8).map((activity) => (
                    <div key={activity.id} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:bg-muted/50">
                      <Activity className="h-4 w-4 text-muted-foreground shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground">{activity.action}</p>
                        <p className="text-[11px] text-muted-foreground truncate">{activity.actor} • {activity.resource}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge variant={activity.status === "success" ? "default" : activity.status === "error" ? "destructive" : "secondary"} className="text-[10px]">
                          {activity.status}
                        </Badge>
                        <time className="text-[11px] text-muted-foreground font-mono tabular-nums">
                          {formatTimestamp(activity.timestamp)}
                        </time>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* System Health & Recent Invoices */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* System Health */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-medium">System Health</CardTitle>
                <ServerCog className="h-4 w-4 text-muted-foreground" />
              </div>
            </CardHeader>
            <CardContent>
              {data.systemHealth.length === 0 ? (
                <DashboardEmptyState label="No system health data available." />
              ) : (
                <div className="space-y-3">
                  {data.systemHealth.map((item) => (
                    <div key={item.name} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium">{item.name}</span>
                        <span className="font-mono tabular-nums text-muted-foreground">{item.value}</span>
                      </div>
                      <Progress value={item.score} className="h-1.5" />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Recent Invoices */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-medium">Recent Invoices</CardTitle>
                <Link href="/super-admin/billing" className="text-xs font-medium text-primary hover:underline">
                  View all
                </Link>
              </div>
            </CardHeader>
            <CardContent>
              {data.recentInvoices.length === 0 ? (
                <DashboardEmptyState label="No recent invoices." />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invoice</TableHead>
                      <TableHead>Hospital</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Due</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.recentInvoices.slice(0, 8).map((inv) => (
                      <TableRow key={inv.invoiceNumber} className="hover:bg-muted/50">
                        <TableCell className="font-mono text-sm">{inv.invoiceNumber}</TableCell>
                        <TableCell className="text-sm">{inv.hospitalName}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums text-sm">{money.format(inv.amount)}</TableCell>
                        <TableCell>
                          <DashboardStatusBadge status={inv.status as "paid" | "pending" | "overdue" | "draft" | "void" | "cancelled" | "refunded" | "partially_paid" | "failed" | "disputed" | "voided" | "failed" } />
                        </TableCell>
                        <TableCell className="text-[11px] text-muted-foreground font-mono tabular-nums">{formatDateOnly(inv.dueDate)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}