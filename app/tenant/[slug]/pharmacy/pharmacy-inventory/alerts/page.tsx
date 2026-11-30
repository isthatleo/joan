"use client";

import { useEffect, useState } from "react";
import { BellRing, Loader2, RefreshCw, ShoppingCart, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatCard } from "@/components/StatCard";
import { StatusPill } from "@/components/StatusPill";

type AlertItem = { id: string; medicationName: string; supplier: string; type: string; severity: string; status: string; stock: number; minStock: number; expiryDate: string | null; daysToExpiry: number | null };
type AlertPayload = { alerts: AlertItem[]; stats: { total: number; open: number; reorderRequested: number; critical: number } };

export default function PharmacyStockAlertsPage() {
  const [data, setData] = useState<AlertPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchAlerts = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    try {
      const res = await fetch("/api/pharmacy/alerts", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load alerts");
      setData(await res.json());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { fetchAlerts(); }, []);

  const act = async (itemId: string, action: string) => {
    await fetch("/api/pharmacy/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itemId, action }) });
    await fetchAlerts(true);
  };

  const severityTone = (value: string): "success" | "warning" | "destructive" | "neutral" => {
    const normalized = value.toLowerCase();
    if (normalized.includes("critical") || normalized.includes("expired") || normalized.includes("out")) return "destructive";
    if (normalized.includes("low") || normalized.includes("warning")) return "warning";
    if (normalized.includes("resolved") || normalized.includes("ok")) return "success";
    return "neutral";
  };

  const statusTone = (value: string): "success" | "warning" | "info" | "neutral" => {
    const normalized = value.toLowerCase();
    if (normalized.includes("reorder")) return "info";
    if (normalized.includes("open")) return "warning";
    if (normalized.includes("dismiss") || normalized.includes("closed")) return "success";
    return "neutral";
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Inventory Risk"
        title="Stock Alerts"
        subtitle="Monitor low stock, expiry exposure, and reorder follow-up from live inventory data."
        actions={
          <Button variant="outline" size="sm" onClick={() => fetchAlerts(true)}>
            <RefreshCw className={refreshing ? "animate-spin" : undefined} />
            Refresh
          </Button>
        }
      />

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard title="Total alerts" value={data?.stats.total ?? 0} tone="primary" />
        <StatCard title="Open" value={data?.stats.open ?? 0} tone="warning" />
        <StatCard title="Reorder requested" value={data?.stats.reorderRequested ?? 0} tone="info" />
        <StatCard title="Critical" value={data?.stats.critical ?? 0} tone="destructive" />
      </div>

      <div className="flex flex-col gap-4">
        {loading ? (
          <SectionCard>
            <div className="py-16 text-center"><Loader2 className="mx-auto size-5 animate-spin text-primary" /></div>
          </SectionCard>
        ) : data?.alerts.length ? data.alerts.map((alert) => (
          <SectionCard key={alert.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <BellRing className="size-4 text-primary" />
                  <p className="font-medium text-foreground">{alert.medicationName}</p>
                  <StatusPill tone={severityTone(alert.severity)}>{alert.severity}</StatusPill>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">Supplier: {alert.supplier}</p>
                <p className="mt-1 text-xs text-muted-foreground">Type: {alert.type} - severity: {alert.severity}</p>
              </div>
              <StatusPill tone={statusTone(alert.status)}>{alert.status}</StatusPill>
            </div>
            <div className="mt-4 grid gap-3 rounded-xl border border-border bg-background p-4 text-xs text-muted-foreground md:grid-cols-3">
              <div>Stock: {alert.stock}</div>
              <div>Minimum target: {alert.minStock}</div>
              <div>{alert.daysToExpiry !== null ? `Expires in ${alert.daysToExpiry} days` : alert.expiryDate ? `Expiry ${alert.expiryDate}` : "No expiry recorded"}</div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => act(alert.id, "reorder")}
                className="border-info/30 bg-info-soft text-info-soft-foreground hover:bg-info/20"
              >
                <ShoppingCart />
                Reorder
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => act(alert.id, "dismiss")}
                className="border-destructive/30 bg-destructive-soft text-destructive-soft-foreground hover:bg-destructive/20"
              >
                <XCircle />
                Dismiss
              </Button>
            </div>
          </SectionCard>
        )) : (
          <SectionCard>
            <p className="py-12 text-center text-sm text-muted-foreground">No stock alerts recorded.</p>
          </SectionCard>
        )}
      </div>
    </div>
  );
}
