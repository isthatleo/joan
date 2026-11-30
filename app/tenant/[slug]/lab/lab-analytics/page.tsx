"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { withTenantPrefix } from "@/lib/tenant-routing";
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  Loader2,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { PageHeader, SectionCard, StatCard } from "@/components/ui";
import { DashboardDefinitionList } from "@/components/zyraos-dashboard";

export default function LabAnalyticsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const hostname = typeof window !== "undefined" ? window.location.hostname : null;
  const path = (value: string) => withTenantPrefix(value, slug, hostname);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async (soft = false) => {
    soft ? setRefreshing(true) : setLoading(true);
    try {
      const res = await fetch(`/api/lab/analytics?slug=${slug}`, { cache: "no-store" });
      setAnalytics(res.ok ? await res.json() : null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { load(); }, [slug]);

  const exportCsv = () => {
    if (!analytics) return;
    const rows = [["metric", "value"], ["totalOrders", analytics.totalOrders], ["completedOrders", analytics.completedOrders], ["pendingOrders", analytics.pendingOrders], ["inProgressOrders", analytics.inProgressOrders], ["criticalResults", analytics.criticalResults], ["averageTurnaroundTime", analytics.averageTurnaroundTime], ["qcPassRate", analytics.qcPassRate], ["lowStock", analytics.lowStock]];
    const blob = new Blob([rows.map((row) => row.join(",")).join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = "lab-analytics.csv"; a.click(); URL.revokeObjectURL(url);
  };

  const categoryRows = useMemo(() => Object.entries(analytics?.testsByCategory || {}), [analytics]);
  const priorityRows = useMemo(() => Object.entries(analytics?.ordersByPriority || {}), [analytics]);

  return (
    <div className="flex flex-col gap-6">
      <Link href={path("/lab")} className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition hover:text-primary">
        <ArrowLeft className="h-4 w-4" />Back to dashboard
      </Link>
      <PageHeader
        eyebrow="Laboratory Analytics"
        title="Analytics"
        subtitle="Live order mix, turnaround, QC pass rate, and stock pressure."
        className="mb-0"
        actions={
          <>
            <button onClick={() => load(true)} className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground transition hover:bg-muted">
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />Refresh
            </button>
            <button onClick={exportCsv} className="inline-flex items-center gap-2 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90">
              <Download className="h-4 w-4" />Export CSV
            </button>
          </>
        }
      />

      {loading ? (
        <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard title="Total Orders" value={analytics?.totalOrders ?? 0} icon={BarChart3} tone="primary" />
            <StatCard title="Completed" value={analytics?.completedOrders ?? 0} icon={CheckCircle2} tone="success" />
            <StatCard title="Pending" value={analytics?.pendingOrders ?? 0} icon={Clock} tone="warning" />
            <StatCard title="Turnaround" value={`${analytics?.averageTurnaroundTime || 0}h`} icon={TrendingUp} tone="info" />
            <StatCard title="QC Pass Rate" value={`${analytics?.qcPassRate || 0}%`} icon={ShieldAlert} tone="neutral" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <SectionCard title="Tests by Category" description="Order volume grouped by test category." leadIcon={<BarChart3 className="h-4 w-4" />}>
              {categoryRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">No category data yet.</p>
              ) : (
                <DashboardDefinitionList items={categoryRows.map(([name, count]) => ({ label: name, value: String(count), mono: true }))} />
              )}
            </SectionCard>
            <SectionCard title="Orders by Priority" description="Worklist mix by assigned priority." leadIcon={<TrendingUp className="h-4 w-4" />}>
              {priorityRows.length === 0 ? (
                <p className="text-sm text-muted-foreground">No priority data yet.</p>
              ) : (
                <DashboardDefinitionList items={priorityRows.map(([name, count]) => ({ label: name, value: String(count), mono: true }))} />
              )}
            </SectionCard>
          </div>

          <SectionCard title="Daily Volume" description="Recent order traffic from the live tenant dataset.">
            {(analytics?.dailyVolume || []).length === 0 ? (
              <p className="text-sm text-muted-foreground">No daily volume recorded yet.</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {(analytics?.dailyVolume || []).slice(-8).map((item: any) => (
                  <div key={item.date} className="rounded-xl border border-border bg-background p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{new Date(item.date).toLocaleDateString()}</p>
                    <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">{item.count}</p>
                    <p className="mt-1 text-xs text-muted-foreground">orders</p>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </>
      )}
    </div>
  );
}
