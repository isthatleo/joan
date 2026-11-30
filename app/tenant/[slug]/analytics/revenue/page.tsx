"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { BarChart3, CalendarClock, CheckCircle, Download, FileText, Loader2, RefreshCw, TrendingUp } from "lucide-react";
import { exportElementAsJpeg, exportElementAsPdf, exportElementAsPng } from "@/lib/export/page-export";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  SectionCard,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import { DashboardDefinitionList, DashboardKpiCard, DashboardMasthead } from "@/components/zyraos-dashboard";

type RevenuePayload = {
  templates: Array<{ key: string; name: string; category: string; description: string; defaultFormat: string; isCustom?: boolean }>;
  totalRevenue: number;
  netRevenue: number;
  monthlyRevenue: number;
  revenueGrowth: number;
  averageTransaction: number;
  transactions: number;
  outstandingInvoices: number;
  collectionRate: number;
  totalExpenses: number;
  claims: { total: number; approved: number; claimed: number; approvedAmount: number; approvalRate: number };
  monthlyTrends: Array<{ month: string; revenue: number; transactions: number; growth: number }>;
  paymentMethods: Array<{ method: string; amount: number; count: number; percentage: number }>;
  topServices: Array<{ name: string; revenue: number; patients: number; percentage: number; avgRevenuePerPatient: number }>;
  departmentRevenue: Array<{ department: string; revenue: number; patients: number; avgRevenuePerPatient: number }>;
  aging: { current: number; days1To30: number; over30: number; overdueAmount: number };
};

type RevenueTab = "overview" | "templates" | "services" | "payments" | "schedule";

const EMPTY: RevenuePayload = { templates: [], totalRevenue: 0, netRevenue: 0, monthlyRevenue: 0, revenueGrowth: 0, averageTransaction: 0, transactions: 0, outstandingInvoices: 0, collectionRate: 0, totalExpenses: 0, claims: { total: 0, approved: 0, claimed: 0, approvedAmount: 0, approvalRate: 0 }, monthlyTrends: [], paymentMethods: [], topServices: [], departmentRevenue: [], aging: { current: 0, days1To30: 0, over30: 0, overdueAmount: 0 } };

function money(value: number) {
  return `$${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function csvEscape(value: unknown) {
  const text = value == null ? "" : String(value);
  return text.includes(",") || text.includes('"') || text.includes("\n") ? `"${text.replace(/"/g, '""')}"` : text;
}

function DefinitionRows({ rows }: { rows: Array<{ label: string; value: string }> }) {
  return <DashboardDefinitionList items={rows.map((row) => ({ label: row.label, value: row.value, mono: true }))} />;
}

export default function RevenueReportsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const reportRef = useRef<HTMLDivElement | null>(null);
  const [data, setData] = useState<RevenuePayload>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [timeRange, setTimeRange] = useState("12m");
  const [activeTab, setActiveTab] = useState<RevenueTab>("overview");
  const [selectedTemplate, setSelectedTemplate] = useState("executive-revenue-summary");
  const [format, setFormat] = useState<"pdf" | "png" | "jpg">("pdf");
  const [frequency, setFrequency] = useState("monthly");
  const [customTemplate, setCustomTemplate] = useState({ name: "", category: "Custom", description: "", frequency: "monthly", defaultFormat: "pdf" });
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const res = await fetch(`/api/tenant/${slug}/analytics/revenue?timeRange=${timeRange}`, { cache: "no-store" });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error || "Failed to load revenue reports");
      setData({ ...EMPTY, ...payload });
      if (!selectedTemplate && payload?.templates?.[0]?.key) setSelectedTemplate(payload.templates[0].key);
    } catch (loadError: any) {
      setError(loadError?.message || "Failed to load revenue reports");
      setData(EMPTY);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (slug) load();
  }, [slug, timeRange]);

  const exportCsv = () => {
    const rows = [["Month", "Revenue", "Transactions", "Growth"], ...data.monthlyTrends.map((row) => [row.month, row.revenue, row.transactions, row.growth])];
    const blob = new Blob([rows.map((row) => row.map(csvEscape).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `revenue-report-${slug}-${timeRange}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportVisual = async (requestedFormat = format) => {
    if (!reportRef.current) return;
    setBusy(requestedFormat);
    try {
      const filename = `revenue-report-${slug}-${selectedTemplate}.${requestedFormat}`;
      if (requestedFormat === "pdf") await exportElementAsPdf(reportRef.current, filename);
      if (requestedFormat === "png") await exportElementAsPng(reportRef.current, filename);
      if (requestedFormat === "jpg") await exportElementAsJpeg(reportRef.current, filename);
    } finally {
      setBusy("");
    }
  };

  const generateReport = async (templateKey = selectedTemplate) => {
    setBusy(templateKey);
    setNotice("");
    setError("");
    try {
      const res = await fetch(`/api/tenant/${slug}/analytics/revenue`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "generate", templateKey, range: timeRange, format }) });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error || "Failed to generate report");
      setSelectedTemplate(templateKey);
      setNotice("Report generated from live data. Use PDF/PNG/JPG to download the formatted report.");
    } catch (generateError: any) {
      setError(generateError?.message || "Failed to generate report");
    } finally {
      setBusy("");
    }
  };

  const scheduleReport = async () => {
    setBusy("schedule");
    setNotice("");
    setError("");
    try {
      const nextRun = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const res = await fetch(`/api/tenant/${slug}/analytics/revenue`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "schedule", templateKey: selectedTemplate, range: timeRange, format, frequency, nextRun }) });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error || "Failed to schedule report");
      setNotice("Report scheduled. The schedule stores the template and range, so it will use fresh data when generated.");
    } catch (scheduleError: any) {
      setError(scheduleError?.message || "Failed to schedule report");
    } finally {
      setBusy("");
    }
  };

  const saveCustomTemplate = async () => {
    setBusy("custom-template");
    setNotice("");
    setError("");
    try {
      const res = await fetch(`/api/tenant/${slug}/analytics/revenue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_template",
          ...customTemplate,
          sections: ["executive-summary", "monthly-trends", "payment-methods", "claims", "collections-aging"],
          metrics: ["totalRevenue", "netRevenue", "collectionRate", "claims", "outstandingInvoices"],
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error || "Failed to save custom template");
      setNotice("Custom report template saved.");
      setCustomTemplate({ name: "", category: "Custom", description: "", frequency: "monthly", defaultFormat: "pdf" });
      await load(true);
      if (payload?.template?.key) setSelectedTemplate(payload.template.key);
    } catch (saveError: any) {
      setError(saveError?.message || "Failed to save custom template");
    } finally {
      setBusy("");
    }
  };

  const controlClass = "inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted disabled:opacity-60";

  if (loading) return <SectionCard className="flex min-h-[60vh] items-center justify-center"><Loader2 className="size-8 animate-spin text-primary" /></SectionCard>;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <DashboardMasthead
        eyebrow="Reports"
        title="Revenue Reports"
        description="Generate, export, and schedule formatted revenue reports from current tenant data."
        actions={
          <>
            <select value={timeRange} onChange={(event) => setTimeRange(event.target.value)} className={`${controlClass} min-w-40`}><option value="3m">Last 3 months</option><option value="6m">Last 6 months</option><option value="12m">Last 12 months</option><option value="1y">Last year</option></select>
            <select value={format} onChange={(event) => setFormat(event.target.value as "pdf" | "png" | "jpg")} className={controlClass}><option value="pdf">PDF</option><option value="png">PNG</option><option value="jpg">JPG</option></select>
            <button onClick={() => load(true)} disabled={refreshing} className={controlClass}><RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />Refresh</button>
            <button onClick={exportCsv} className={controlClass}><Download className="size-4" />CSV</button>
            <button onClick={() => exportVisual()} disabled={!!busy} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60"><Download className="size-4" />Download {format.toUpperCase()}</button>
          </>
        }
      />

      {(error || notice) && (
        <SectionCard className={error ? "border-destructive/30 bg-destructive/10 text-sm text-destructive" : "border-success/30 bg-success/10 text-sm text-success-soft-foreground"}>
          {error || notice}
        </SectionCard>
      )}

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as RevenueTab)} className="gap-6">
        <SectionCard title="Report Sections" description="Build, generate, and schedule revenue reporting templates.">
          <TabsList className="flex h-auto max-w-full flex-wrap justify-start gap-1 rounded-xl bg-muted/70 p-1">
            {(["overview", "templates", "services", "payments", "schedule"] as RevenueTab[]).map((tab) => (
              <TabsTrigger key={tab} value={tab} className="rounded-lg px-4 py-2 capitalize data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">{tab}</TabsTrigger>
            ))}
          </TabsList>
        </SectionCard>

        <div ref={reportRef} className="flex min-w-0 flex-col gap-6 rounded-2xl bg-background p-1">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <DashboardKpiCard title="Total Revenue" value={money(data.totalRevenue)} icon={TrendingUp} />
            <DashboardKpiCard title="Net Revenue" value={money(data.netRevenue)} icon={BarChart3} />
            <DashboardKpiCard title="Collection Rate" value={`${data.collectionRate}%`} icon={CheckCircle} />
            <DashboardKpiCard title="Outstanding" value={money(data.outstandingInvoices)} icon={FileText} />
          </div>

          <TabsContent value="overview" className="mt-0">
            <div className="grid min-w-0 gap-6 lg:grid-cols-2">
              <SectionCard title="Monthly Revenue" description="Revenue and transactions by reporting period.">
                <DefinitionRows rows={data.monthlyTrends.map((row) => ({ label: `${row.month} - ${row.transactions} txns`, value: `${money(row.revenue)} (${row.growth}%)` }))} />
              </SectionCard>
              <SectionCard title="Claims and Collections" description="Approval and collection exposure for the selected range.">
                <DefinitionRows rows={[
                  { label: "Claim approval rate", value: `${data.claims.approvalRate}%` },
                  { label: "Claimed amount", value: money(data.claims.claimed) },
                  { label: "Approved claim amount", value: money(data.claims.approvedAmount) },
                  { label: "Overdue amount", value: money(data.aging.overdueAmount) },
                ]} />
              </SectionCard>
            </div>
          </TabsContent>

          <TabsContent value="services" className="mt-0">
            <SectionCard title="Revenue by Service" description="Service-level revenue contribution and patient volume.">
              <DefinitionRows rows={data.topServices.map((item) => ({ label: `${item.name} - ${item.patients} patients`, value: `${money(item.revenue)} (${item.percentage}%)` }))} />
            </SectionCard>
          </TabsContent>

          <TabsContent value="payments" className="mt-0">
            <SectionCard title="Payment Method Breakdown" description="Collections grouped by payment channel.">
              <DefinitionRows rows={data.paymentMethods.map((item) => ({ label: `${item.method} - ${item.count} payments`, value: `${money(item.amount)} (${item.percentage}%)` }))} />
            </SectionCard>
          </TabsContent>

          <TabsContent value="templates" className="mt-0">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <SectionCard
                title="Custom template"
                description="Create a custom report template."
                className="border-primary/30 bg-primary-soft/30"
              >
                <div className="space-y-3">
                  <input value={customTemplate.name} onChange={(event) => setCustomTemplate((current) => ({ ...current, name: event.target.value }))} placeholder="Template name" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary/50" />
                  <input value={customTemplate.category} onChange={(event) => setCustomTemplate((current) => ({ ...current, category: event.target.value }))} placeholder="Category" className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary/50" />
                  <textarea value={customTemplate.description} onChange={(event) => setCustomTemplate((current) => ({ ...current, description: event.target.value }))} placeholder="What should this report include?" className="min-h-24 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary/50" />
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <select value={customTemplate.frequency} onChange={(event) => setCustomTemplate((current) => ({ ...current, frequency: event.target.value }))} className="rounded-lg border border-border bg-background px-3 py-2 text-sm"><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option></select>
                    <select value={customTemplate.defaultFormat} onChange={(event) => setCustomTemplate((current) => ({ ...current, defaultFormat: event.target.value }))} className="rounded-lg border border-border bg-background px-3 py-2 text-sm"><option value="pdf">PDF</option><option value="png">PNG</option><option value="jpg">JPG</option></select>
                  </div>
                  <button onClick={saveCustomTemplate} disabled={busy === "custom-template" || !customTemplate.name.trim()} className="w-full rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60">Save custom template</button>
                </div>
              </SectionCard>
              {data.templates.map((template) => (
                <Card key={template.key} className={`min-w-0 p-4 ${selectedTemplate === template.key ? "border-primary/40 bg-primary-soft/40" : ""}`}>
                  <CardHeader className="pb-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{template.category}{template.isCustom ? " - Custom" : ""}</p>
                    <CardTitle className="text-base font-semibold">{template.name}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-muted-foreground">{template.description}</CardContent>
                  <CardFooter className="px-0 pb-0">
                    <button onClick={() => generateReport(template.key)} disabled={!!busy} className={controlClass}><FileText className="size-4" />Generate</button>
                  </CardFooter>
                </Card>
              ))}
            </div>
          </TabsContent>

          <TabsContent value="schedule" className="mt-0">
            <SectionCard
              title="Schedule Report"
              description="Store the template, range, and format; scheduled runs query fresh data."
              leadIcon={<CalendarClock className="size-4" />}
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <select value={selectedTemplate} onChange={(e) => setSelectedTemplate(e.target.value)} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">{data.templates.map((template) => <option key={template.key} value={template.key}>{template.name}</option>)}</select>
                <select value={frequency} onChange={(e) => setFrequency(e.target.value)} className="rounded-lg border border-border bg-background px-3 py-2 text-sm"><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option></select>
                <button onClick={scheduleReport} disabled={!!busy} className="inline-flex items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60">Schedule live-data report</button>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">Scheduled reports store template, range, and format only. When the scheduler generates the report, it queries fresh data for the selected period.</p>
            </SectionCard>
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
