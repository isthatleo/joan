"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatCard } from "@/components/StatCard";

type AnalyticsPayload = { summary: { totalPrescriptions: number; filledPrescriptions: number; inventoryValue: number; lowStockItems: number; openAlerts: number; activeInteractionRisks: number; activeSuppliers: number }; trends: { labels: string[]; dispensed: number[]; revenue: number[] }; topMedications: Array<{ name: string; quantity: number }>; categoryMix: Record<string, number> };

export default function PharmacyAnalyticsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const fetchAnalytics = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const res = await fetch(`/api/tenant/${slug}/pharmacy/analytics`, { cache: "no-store" });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error || "Failed to load analytics");
      setData(payload);
    } catch (analyticsError: any) {
      setError(analyticsError?.message || "Failed to load analytics");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { if (slug) fetchAnalytics(); }, [slug]);

  const exportCsv = () => {
    if (!data) return;
    const rows = [["Metric", "Value"], ...Object.entries(data.summary).map(([key, value]) => [key, String(value)])];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "pharmacy-analytics.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const categoryEntries = useMemo(() => Object.entries(data?.categoryMix || {}), [data]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Analytics"
        title="Pharmacy Analytics"
        subtitle="Operational and clinical performance signals across dispensing, stock, and medication demand."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => fetchAnalytics(true)}>
              <RefreshCw className={refreshing ? "animate-spin" : undefined} />
              Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download />
              Export CSV
            </Button>
          </>
        }
      />
      {error ? <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div> : null}

      <div className="grid gap-4 md:grid-cols-4 xl:grid-cols-7">
        {Object.entries(data?.summary || {}).map(([label, value]) => {
          const formatted = typeof value === "number" && label.toLowerCase().includes("value") ? `$${value.toFixed(2)}` : value;
          return (
            <StatCard
              key={label}
              title={label.replace(/([A-Z])/g, " $1")}
              value={formatted}
              tone={label.toLowerCase().includes("risk") || label.toLowerCase().includes("low") || label.toLowerCase().includes("alert") ? "warning" : "primary"}
            />
          );
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Dispensing Trend" description="Dispensed volume and recorded revenue by period.">
          <div className="space-y-3">
            {loading ? (
              <div className="py-8 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-primary" /></div>
            ) : data?.trends.labels.length ? data.trends.labels.map((label, index) => (
              <div key={label} className="rounded-xl border border-border bg-background p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-foreground">{label}</span>
                  <span className="text-xs text-muted-foreground">{data.trends.dispensed[index]} dispensed / ${data.trends.revenue[index].toFixed(2)}</span>
                </div>
              </div>
            )) : <p className="text-sm text-muted-foreground">No trend data available.</p>}
          </div>
        </SectionCard>
        <SectionCard title="Medication Demand" description="Most dispensed medications in the selected period.">
          <div className="space-y-3">
            {loading ? (
              <div className="py-8 text-center"><Loader2 className="mx-auto h-5 w-5 animate-spin text-primary" /></div>
            ) : data?.topMedications.length ? data.topMedications.map((item) => (
              <div key={item.name} className="rounded-xl border border-border bg-background p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-foreground">{item.name}</span>
                  <span className="text-xs text-muted-foreground">{item.quantity} units</span>
                </div>
              </div>
            )) : <p className="text-sm text-muted-foreground">No medication demand recorded.</p>}
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Inventory Category Mix" description="Stocked item distribution across pharmacy categories.">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {categoryEntries.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-border bg-background p-4">
              <p className="text-sm font-medium text-foreground">{label}</p>
              <p className="mt-2 text-xs text-muted-foreground">{value} stocked items</p>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
