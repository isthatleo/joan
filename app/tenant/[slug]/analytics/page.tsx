"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { Activity, AlertTriangle, BarChart3, Download, DollarSign, FileText, Loader2, RefreshCw, Search, ShieldCheck, Users } from "lucide-react";
import { exportElementAsJpeg, exportElementAsPdf, exportElementAsPng } from "@/lib/export/page-export";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  SectionCard,
  StatCard,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import { DashboardMasthead } from "@/components/zyraos-dashboard";

type AnalyticsPayload = {
  range: string;
  generatedAt: string;
  metrics: Record<string, number>;
  trends: Array<{ label: string; patients: number; appointments: number; revenue: number }>;
  appointmentStatus: Array<{ status: string; count: number }>;
  roleMix: Array<{ role: string; count: number }>;
  financial: Record<string, number>;
  insights: Array<{ title: string; value: string; detail: string }>;
};

type AnalyticsTab = "overview" | "patients" | "financial" | "operations" | "risk";

const EMPTY: AnalyticsPayload = { range: "30d", generatedAt: "", metrics: {}, trends: [], appointmentStatus: [], roleMix: [], financial: {}, insights: [] };

function money(value: number) {
  return `$${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function csvEscape(value: unknown) {
  const text = value == null ? "" : String(value);
  return text.includes(",") || text.includes('"') || text.includes("\n") ? `"${text.replace(/"/g, '""')}"` : text;
}

export default function AnalyticsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const exportRef = useRef<HTMLDivElement | null>(null);
  const [data, setData] = useState<AnalyticsPayload>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [timeRange, setTimeRange] = useState("30d");
  const [activeTab, setActiveTab] = useState<AnalyticsTab>("overview");
  const [query, setQuery] = useState("");
  const [trendPage, setTrendPage] = useState(0);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState("");

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const res = await fetch(`/api/tenant/${slug}/analytics?timeRange=${encodeURIComponent(timeRange)}`, { cache: "no-store" });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error || "Failed to load analytics");
      setData({ ...EMPTY, ...payload });
    } catch (loadError: any) {
      setError(loadError?.message || "Failed to load analytics");
      setData(EMPTY);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (slug) load();
  }, [slug, timeRange]);

  useEffect(() => {
    setTrendPage(0);
  }, [timeRange, data.trends.length]);

  const filteredInsights = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data.insights;
    return data.insights.filter((item) => [item.title, item.value, item.detail].join(" ").toLowerCase().includes(q));
  }, [data.insights, query]);

  const trendPageSize = 7;
  const trendPageCount = Math.max(1, Math.ceil(data.trends.length / trendPageSize));
  const pagedTrends = data.trends.slice(trendPage * trendPageSize, trendPage * trendPageSize + trendPageSize);

  const exportCsv = () => {
    const rows = [
      ["Metric", "Value"],
      ...Object.entries(data.metrics).map(([key, value]) => [key, value]),
      [],
      ["Trend", "Patients", "Appointments", "Revenue"],
      ...data.trends.map((row) => [row.label, row.patients, row.appointments, row.revenue]),
    ];
    const blob = new Blob([rows.map((row) => row.map(csvEscape).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `hospital-analytics-${slug}-${timeRange}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportVisual = async (format: "pdf" | "png" | "jpg") => {
    if (!exportRef.current) return;
    setExporting(format);
    try {
      const filename = `hospital-analytics-${slug}-${timeRange}.${format}`;
      if (format === "pdf") await exportElementAsPdf(exportRef.current, filename);
      if (format === "png") await exportElementAsPng(exportRef.current, filename);
      if (format === "jpg") await exportElementAsJpeg(exportRef.current, filename);
    } finally {
      setExporting("");
    }
  };

  const cards = [
    { label: "Patients", value: data.metrics.totalPatients || 0, detail: `${data.metrics.newPatients || 0} new`, icon: Users, tone: "info" as const, tab: "patients" as const },
    { label: "Revenue", value: money(data.metrics.totalRevenue || 0), detail: `${money(data.metrics.netRevenue || 0)} net`, icon: DollarSign, tone: "success" as const, tab: "financial" as const },
    { label: "Appointments", value: data.metrics.totalAppointments || 0, detail: `${data.metrics.completionRate || 0}% completion`, icon: Activity, tone: "warning" as const, tab: "operations" as const },
    { label: "Claims", value: `${data.metrics.claimApprovalRate || 0}%`, detail: `${data.metrics.claimDenialRate || 0}% denial`, icon: FileText, tone: "primary" as const, tab: "financial" as const },
    { label: "Risk Events", value: data.metrics.riskEvents || 0, detail: `${data.metrics.auditEvents || 0} audit events`, icon: ShieldCheck, tone: "destructive" as const, tab: "risk" as const },
  ];

  const controlClass = "inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted disabled:opacity-60";

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <DashboardMasthead
        eyebrow="Analytics & Insights"
        title="Hospital Analytics"
        description="Real-time tenant analytics across clinical operations, finance, staffing, claims, and audit risk."
        actions={
          <>
            <select value={timeRange} onChange={(event) => setTimeRange(event.target.value)} className={`${controlClass} min-w-36`}>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
              <option value="90d">Last 90 days</option>
              <option value="1y">Last year</option>
            </select>
            <button onClick={() => load(true)} disabled={refreshing} className={controlClass}><RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />Refresh</button>
            <button onClick={exportCsv} className={controlClass}><Download className="size-4" />CSV</button>
            <button onClick={() => exportVisual("pdf")} disabled={!!exporting} className={controlClass}>PDF</button>
            <button onClick={() => exportVisual("png")} disabled={!!exporting} className={controlClass}>PNG</button>
            <button onClick={() => exportVisual("jpg")} disabled={!!exporting} className={controlClass}>JPG</button>
          </>
        }
      />

      {error && <SectionCard className="border-destructive/30 bg-destructive/10 text-sm text-destructive">{error}</SectionCard>}

      {loading ? (
        <SectionCard className="flex min-h-[40vh] items-center justify-center">
          <Loader2 className="size-8 animate-spin text-primary" />
        </SectionCard>
      ) : (
        <div ref={exportRef} className="flex min-w-0 flex-col gap-6 rounded-2xl bg-background p-1">
          <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as AnalyticsTab)} className="gap-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {cards.map((card) => (
                <button key={card.label} type="button" onClick={() => setActiveTab(card.tab)} className="min-w-0 rounded-2xl text-left transition hover:shadow-md">
                  <StatCard title={card.label} value={card.value} subtitle={card.detail} icon={card.icon} tone={card.tone} />
                </button>
              ))}
            </div>

            <SectionCard
              title="Report Views"
              description="Switch between operational lenses and search the insight summary."
              actions={
                <div className="relative w-full min-w-0 sm:w-72">
                  <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search insights..." className="w-full rounded-lg border border-border bg-background py-2 pl-10 pr-3 text-sm outline-none focus:border-primary/50" />
                </div>
              }
            >
              <TabsList className="flex h-auto max-w-full flex-wrap justify-start gap-1 rounded-xl bg-muted/70 p-1">
                {(["overview", "patients", "financial", "operations", "risk"] as AnalyticsTab[]).map((tab) => (
                  <TabsTrigger key={tab} value={tab} className="rounded-lg px-4 py-2 capitalize data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">{tab}</TabsTrigger>
                ))}
              </TabsList>
            </SectionCard>

            <div className="grid min-w-0 gap-6 xl:grid-cols-[1.25fr_0.75fr]">
              <SectionCard
                title="Activity Trend"
                description="Patient, appointment, and revenue movement across the selected period."
                leadIcon={<BarChart3 className="size-4" />}
                actions={
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <button onClick={() => setTrendPage((page) => Math.max(0, page - 1))} disabled={trendPage === 0} className={controlClass}>Previous</button>
                    <span>Page {trendPage + 1} of {trendPageCount}</span>
                    <button onClick={() => setTrendPage((page) => Math.min(trendPageCount - 1, page + 1))} disabled={trendPage >= trendPageCount - 1} className={controlClass}>Next</button>
                  </div>
                }
              >
                <div className="space-y-3">
                  {pagedTrends.map((row, index) => (
                    <Card key={`${row.label}-${trendPage}-${index}`} className="min-w-0 bg-background">
                      <CardHeader className="flex flex-row items-center justify-between gap-3 pb-2">
                        <CardTitle className="text-sm font-semibold">{row.label}</CardTitle>
                        <span className="text-sm font-semibold tabular-nums">{money(row.revenue)}</span>
                      </CardHeader>
                      <CardContent className="grid grid-cols-1 gap-2 text-xs text-muted-foreground sm:grid-cols-3">
                        <span>{row.patients} patients</span>
                        <span>{row.appointments} appts</span>
                        <span>{money(row.revenue)} revenue</span>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </SectionCard>

              <div className="flex min-w-0 flex-col gap-6">
                <SectionCard title="Insights" description="Highlighted movements and notes from the reporting period.">
                  <div className="space-y-3">
                    {filteredInsights.length === 0 ? <p className="text-sm text-muted-foreground">No matching insights.</p> : filteredInsights.map((item) => (
                      <Card key={item.title} className="min-w-0 bg-background">
                        <CardHeader className="pb-2"><CardTitle className="text-sm font-semibold">{item.title}: {item.value}</CardTitle></CardHeader>
                        <CardContent className="text-sm text-muted-foreground">{item.detail}</CardContent>
                      </Card>
                    ))}
                  </div>
                </SectionCard>

                <SectionCard title="User Role Mix" description="Distribution of tenant users by assigned role.">
                  <div className="space-y-2">
                    {data.roleMix.map((item) => (
                      <div key={item.role} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-background px-3 py-2 text-sm">
                        <span className="min-w-0 capitalize">{item.role.replace(/_/g, " ")}</span>
                        <span className="font-semibold tabular-nums">{item.count}</span>
                      </div>
                    ))}
                  </div>
                </SectionCard>
              </div>
            </div>

            <TabsContent value="financial" className="mt-0">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {Object.entries(data.financial).map(([key, value]) => (
                  <SectionCard key={key} title={key.replace(/([A-Z])/g, " $1")} className="min-w-0">
                    <p className="text-2xl font-bold tabular-nums">{money(value)}</p>
                  </SectionCard>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="operations" className="mt-0">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {data.appointmentStatus.map((item) => (
                  <SectionCard key={item.status} title={item.status || "Unknown"} className="min-w-0">
                    <p className="text-3xl font-bold tabular-nums">{item.count}</p>
                  </SectionCard>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="risk" className="mt-0">
              <SectionCard title="Risk Summary" description="Audit events requiring follow-up." leadIcon={<AlertTriangle className="size-4" />}>
                <p className="text-sm text-muted-foreground">{data.metrics.riskEvents || 0} failed/error audit events were detected in this period. Use the audit logs page for full drill-down.</p>
              </SectionCard>
            </TabsContent>

            <TabsContent value="patients" className="mt-0">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <SectionCard title="Active Patients" className="min-w-0"><p className="text-3xl font-bold tabular-nums">{data.metrics.activePatients || 0}</p></SectionCard>
                <SectionCard title="New Patients" className="min-w-0"><p className="text-3xl font-bold tabular-nums">{data.metrics.newPatients || 0}</p></SectionCard>
                <SectionCard title="Recent Visits" className="min-w-0"><p className="text-3xl font-bold tabular-nums">{data.metrics.recentVisits || 0}</p></SectionCard>
              </div>
            </TabsContent>
          </Tabs>
        </div>
      )}
    </div>
  );
}
