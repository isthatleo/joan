"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, RefreshCw, Search, Truck, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatCard } from "@/components/StatCard";
import { StatusPill } from "@/components/StatusPill";

type QueueItem = { id: string; prescriptionId: string; patientName: string; doctorName: string; status: string; priority: string; createdAt: string; billing?: { invoiceId: string; totalAmount: number; amountDue: number; paidAmount: number; currency: string; status: string; clearedForTakeHomeDispense: boolean } | null; medications: Array<{ medicationId: string; name: string; quantity: number; dispensed: number; dosage: string }> };
type QueuePayload = { queue: QueueItem[]; stats: { pending: number; inProgress: number; partial: number; dispensedToday: number } };

export default function PharmacyDispensingPage() {
  const [data, setData] = useState<QueuePayload | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchQueue = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    try {
      const res = await fetch(`/api/pharmacy/dispensing?status=${status}&search=${encodeURIComponent(search)}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load queue");
      setData(await res.json());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { fetchQueue(); }, [status]);

  const filteredQueue = (data?.queue || []).filter((item) => {
    const term = search.trim().toLowerCase();
    return !term || item.patientName.toLowerCase().includes(term) || item.prescriptionId.toLowerCase().includes(term);
  });
  const formatCurrency = (value: number, currency = "USD") =>
    new Intl.NumberFormat("en-US", { style: "currency", currency }).format(value || 0);

  const act = async (prescriptionId: string, action: string) => {
    await fetch("/api/pharmacy/dispensing", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prescriptionId, action }) });
    await fetchQueue(true);
  };

  const statusTone = (value: string): "success" | "info" | "destructive" | "warning" => {
    const normalized = value.toLowerCase();
    if (normalized.includes("dispens") && !normalized.includes("part")) return "success";
    if (normalized.includes("partial") || normalized.includes("progress")) return "info";
    if (normalized.includes("reject") || normalized.includes("cancelled")) return "destructive";
    return "warning";
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Fulfilment"
        title="Dispensing Queue"
        subtitle="Start, complete, or partially dispense queued medication orders with stock-aware actions."
        actions={
          <Button variant="outline" size="sm" onClick={() => fetchQueue(true)}>
            <RefreshCw className={refreshing ? "animate-spin" : undefined} />
            Refresh
          </Button>
        }
      />

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard title="Pending" value={data?.stats.pending ?? 0} tone="warning" />
        <StatCard title="In progress" value={data?.stats.inProgress ?? 0} tone="info" />
        <StatCard title="Partial" value={data?.stats.partial ?? 0} tone="primary" />
        <StatCard title="Dispensed today" value={data?.stats.dispensedToday ?? 0} tone="success" />
      </div>

      <SectionCard title="Queue filters" description="Search by patient or prescription and narrow by workflow status.">
        <div className="grid gap-3 lg:grid-cols-[1fr_180px]">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient or prescription"
              className="h-11 pl-10"
            />
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filter by status"
            className="h-11 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none"
          >
            <option value="all">All status</option>
            <option value="pending">Pending</option>
            <option value="dispensing">Dispensing</option>
            <option value="partially-filled">Partial</option>
            <option value="dispensed">Dispensed</option>
          </select>
        </div>
      </SectionCard>

      <div className="grid gap-4 xl:grid-cols-2">
        {loading ? <div className="col-span-full flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div> : null}
        {!loading && filteredQueue.map((item) => (
          <SectionCard key={item.id}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-medium text-foreground">{item.patientName}</p>
                <p className="text-xs text-muted-foreground">Rx #{item.prescriptionId.slice(-6)} - {item.doctorName}</p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <StatusPill tone={statusTone(item.status)}>{item.status}</StatusPill>
                <StatusPill tone={item.priority.toLowerCase() === "urgent" ? "destructive" : "neutral"}>{item.priority}</StatusPill>
              </div>
            </div>
            <div className="mt-4 space-y-3">
              {item.medications.map((med) => (
                <div key={med.medicationId} className="rounded-xl border border-border bg-background p-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-foreground">{med.name}</p>
                    <span className="text-xs text-muted-foreground">{med.dispensed}/{med.quantity} units</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{med.dosage}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-xl border border-border bg-background p-3">
              <p className="text-xs uppercase tracking-[0.2em] text-muted-foreground">Checkout</p>
              <p className="mt-2 text-sm font-medium text-foreground">
                {item.billing?.clearedForTakeHomeDispense ? "Cleared for take-home dispense" : `Outstanding ${formatCurrency(item.billing?.amountDue ?? 0, item.billing?.currency || "USD")}`}
              </p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => act(item.prescriptionId, "start")}>Start</Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!item.billing?.clearedForTakeHomeDispense}
                onClick={() => act(item.prescriptionId, "partial")}
                className="border-amber-500/30 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300"
              >
                <Truck />
                Partial
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!item.billing?.clearedForTakeHomeDispense}
                onClick={() => act(item.prescriptionId, "complete")}
                className="border-green-500/30 bg-green-500/10 text-green-700 hover:bg-green-500/20 dark:text-green-300"
              >
                <CheckCircle2 />
                Complete
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => act(item.prescriptionId, "reject")}
                className="border-red-500/30 bg-red-500/10 text-red-700 hover:bg-red-500/20 dark:text-red-300"
              >
                <XCircle />
                Reject
              </Button>
            </div>
          </SectionCard>
        ))}
      </div>
    </div>
  );
}
