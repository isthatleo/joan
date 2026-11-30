"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { withTenantPrefix } from "@/lib/tenant-routing";
import { AlertTriangle, ArrowLeft, Boxes, Loader2, Pencil, Plus, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

function statusTone(status?: string) {
  const value = String(status || "").toLowerCase();
  if (value === "low" || value === "expiring") return "warning" as const;
  if (value === "out" || value === "expired") return "destructive" as const;
  if (value === "ok" || value === "healthy") return "success" as const;
  return "neutral" as const;
}

export default function LabInventoryPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const hostname = typeof window !== "undefined" ? window.location.hostname : null;
  const path = (value: string) => withTenantPrefix(value, slug, hostname);
  const [items, setItems] = useState<any[]>([]);
  const [stats, setStats] = useState<any>({ total: 0, lowStock: 0, expiringSoon: 0, inStock: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [draft, setDraft] = useState<any>({ id: "", name: "", quantity: 0, expiryDate: "" });
  const [open, setOpen] = useState(false);

  const load = async (soft = false) => {
    soft ? setRefreshing(true) : setLoading(true);
    try {
      const res = await fetch(`/api/lab/inventory?slug=${slug}`, { cache: "no-store" });
      const payload = res.ok ? await res.json() : { items: [], stats: {} };
      setItems(Array.isArray(payload?.items) ? payload.items : []);
      setStats(payload?.stats || {});
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { load(); }, [slug]);

  const submit = async () => {
    const endpoint = draft.id ? `/api/lab/inventory/${draft.id}` : `/api/lab/inventory`;
    const method = draft.id ? "PATCH" : "POST";
    const res = await fetch(endpoint, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...draft, slug }) });
    if (res.ok) {
      setOpen(false);
      setDraft({ id: "", name: "", quantity: 0, expiryDate: "" });
      await load(true);
    }
  };

  const filtered = useMemo(() => items.filter((item) => {
    const q = search.toLowerCase();
    const matchesSearch = String(item.name || "").toLowerCase().includes(q);
    const matchesStatus = statusFilter === "all" || String(item.status || "") === statusFilter || String(item.expiryStatus || "") === statusFilter;
    return matchesSearch && matchesStatus;
  }), [items, search, statusFilter]);

  return (
    <div className="flex flex-col gap-6">
      <Link href={path("/lab")} className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition hover:text-primary">
        <ArrowLeft className="h-4 w-4" />Back to dashboard
      </Link>
      <PageHeader
        eyebrow="Laboratory Supply"
        title="Inventory"
        subtitle="Supply coverage, expiry watch, and direct stock updates."
        className="mb-0"
        actions={
          <>
            <button onClick={() => load(true)} className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground transition hover:bg-muted">
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />Refresh
            </button>
            <button onClick={() => { setDraft({ id: "", name: "", quantity: 0, expiryDate: "" }); setOpen(true); }} className="inline-flex items-center gap-2 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90">
              <Plus className="h-4 w-4" />Add Item
            </button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Total Items" value={stats.total || 0} icon={Boxes} tone="primary" />
        <StatCard title="Low Stock" value={stats.lowStock || 0} icon={AlertTriangle} tone="warning" />
        <StatCard title="Expiring Soon" value={stats.expiringSoon || 0} icon={ShieldAlert} tone="destructive" />
        <StatCard title="Healthy Stock" value={stats.inStock || 0} icon={Boxes} tone="success" />
      </div>

      <SectionCard title="Find inventory" description="Filter by item name or supply status." leadIcon={<Search className="h-4 w-4" />}>
        <div className="flex flex-col gap-3 md:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search inventory" className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-3 text-sm" />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-10 rounded-lg border border-border bg-background px-3 text-sm">
            <option value="all">All status</option>
            <option value="ok">Healthy</option>
            <option value="low">Low stock</option>
            <option value="expiring">Expiring</option>
          </select>
        </div>
      </SectionCard>

      {stats.lowStock > 0 && (
        <div className="flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning-soft p-4 text-warning-soft-foreground">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <div className="flex items-center gap-2">
              <p className="font-medium">Stock attention required</p>
              <StatusPill tone="warning" withDot>Review</StatusPill>
            </div>
            <p className="mt-1 text-sm opacity-80">{stats.lowStock} inventory items need replenishment planning.</p>
          </div>
        </div>
      )}

      <SectionCard title="Supply Register" description="Current quantity, reorder level, and expiry exposure." flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-[0.2em] text-muted-foreground"><tr><th className="px-4 py-3">Item</th><th className="px-4 py-3">Quantity</th><th className="px-4 py-3">Reorder</th><th className="px-4 py-3">Expiry</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Actions</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" /></td></tr> : filtered.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">No inventory items found.</td></tr> : filtered.map((item) => {
                const status = item.expiryStatus === "expiring" ? "expiring" : item.status;
                return (
                  <tr key={item.id} className="border-t border-border">
                    <td className="px-4 py-3"><p className="font-medium text-foreground">{item.name}</p><p className="text-xs text-muted-foreground">{item.location}</p></td>
                    <td className="px-4 py-3 tabular-nums text-foreground">{item.quantity}</td>
                    <td className="px-4 py-3 tabular-nums text-foreground">{item.reorderLevel}</td>
                    <td className="px-4 py-3 text-foreground">{item.expiryDate ? new Date(item.expiryDate).toLocaleDateString() : "-"}</td>
                    <td className="px-4 py-3"><StatusPill tone={statusTone(status)} withDot>{String(status || "unknown")}</StatusPill></td>
                    <td className="px-4 py-3"><button onClick={() => { setDraft({ id: item.id, name: item.name, quantity: item.quantity, expiryDate: item.expiryDate ? new Date(item.expiryDate).toISOString().slice(0,10) : "" }); setOpen(true); }} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"><Pencil className="h-3.5 w-3.5" />Update</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg">
            <SectionCard title={draft.id ? "Update item" : "Add inventory item"} description="Adjust supply quantity or expiry date.">
              <div className="grid gap-4">
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Item name" className="h-10 rounded-lg border border-border bg-background px-3 text-sm" />
                <input type="number" value={draft.quantity} onChange={(e) => setDraft({ ...draft, quantity: Number(e.target.value) })} placeholder="Quantity" className="h-10 rounded-lg border border-border bg-background px-3 text-sm" />
                <input type="date" value={draft.expiryDate} onChange={(e) => setDraft({ ...draft, expiryDate: e.target.value })} className="h-10 rounded-lg border border-border bg-background px-3 text-sm" />
              </div>
              <div className="mt-6 flex justify-end gap-3">
                <button onClick={() => setOpen(false)} className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted">Cancel</button>
                <button onClick={submit} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Save</button>
              </div>
            </SectionCard>
          </div>
        </div>
      )}
    </div>
  );
}
