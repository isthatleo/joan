"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { withTenantPrefix } from "@/lib/tenant-routing";
import { Activity, ArrowLeft, CheckCircle2, Clock, Loader2, RefreshCw, TrendingUp } from "lucide-react";
import { PageHeader, SectionCard, StatCard } from "@/components/ui";
import { DashboardDefinitionList } from "@/components/zyraos-dashboard";

export default function LabPerformancePage() {
  const params = useParams();
  const slug = params?.slug as string;
  const hostname = typeof window !== "undefined" ? window.location.hostname : null;
  const path = (value: string) => withTenantPrefix(value, slug, hostname);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async (soft = false) => {
    soft ? setRefreshing(true) : setLoading(true);
    try {
      const res = await fetch(`/api/lab/performance?slug=${slug}`, { cache: "no-store" });
      setData(res.ok ? await res.json() : null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { load(); }, [slug]);

  return (
    <div className="flex flex-col gap-6">
      <Link href={path("/lab")} className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition hover:text-primary">
        <ArrowLeft className="h-4 w-4" />Back to dashboard
      </Link>
      <PageHeader
        eyebrow="Laboratory Performance"
        title="Performance"
        subtitle="Operational health derived from throughput, completion, inventory, and QC signals."
        className="mb-0"
        actions={
          <button onClick={() => load(true)} className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground transition hover:bg-muted">
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />Refresh
          </button>
        }
      />

      {loading ? (
        <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard title="Health" value={data?.systemHealth || "-"} icon={Activity} tone="primary" />
            <StatCard title="Uptime" value={data?.uptime || "-"} icon={Activity} tone="success" />
            <StatCard title="Completion Rate" value={`${data?.completionRate || 0}%`} icon={CheckCircle2} tone="info" />
            <StatCard title="Avg Response" value={`${data?.apiResponseTime || 0}ms`} icon={Clock} tone="neutral" />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <SectionCard title="Throughput" description="Completed work over recent periods." leadIcon={<Activity className="h-4 w-4" />}>
              <DashboardDefinitionList items={[
                { label: "Today", value: data?.throughput?.today || 0, mono: true },
                { label: "Week", value: data?.throughput?.week || 0, mono: true },
                { label: "Month", value: data?.throughput?.month || 0, mono: true },
              ]} />
            </SectionCard>
            <SectionCard title="Core Metrics" description="Turnaround and worklist signals." leadIcon={<TrendingUp className="h-4 w-4" />}>
              <DashboardDefinitionList items={[
                { label: "Turnaround", value: `${data?.averageTurnaroundHours || 0}h`, mono: true },
                { label: "Queue Pressure", value: data?.queuePressure || 0, mono: true },
                { label: "Recent Results", value: data?.recentResults || 0, mono: true },
              ]} />
            </SectionCard>
            <SectionCard title="Quality Signals" description="Quality and coverage indicators." leadIcon={<CheckCircle2 className="h-4 w-4" />}>
              <DashboardDefinitionList items={[
                { label: "QC Pass Rate", value: `${data?.qcPassRate || 0}%`, mono: true },
                { label: "Inventory Coverage", value: `${data?.inventoryCoverage || 0}%`, mono: true },
                { label: "Active Users", value: data?.activeUsers || 0, mono: true },
              ]} />
            </SectionCard>
          </div>
        </>
      )}
    </div>
  );
}
