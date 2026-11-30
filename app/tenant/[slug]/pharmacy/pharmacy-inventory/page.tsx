"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2, Pencil, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatCard } from "@/components/StatCard";
import { StatusPill } from "@/components/StatusPill";

type InventoryItem = { id: string; name: string; genericName: string; category: string; dosage: string; stock: number; minStock: number; maxStock: number; supplier: string; supplierId?: string | null; unitPrice: number; expiryDate: string | null; batchNumber: string; location: string; status: string };
type Supplier = { id: string; name: string };

type InventoryPayload = { items: InventoryItem[]; stats: { total: number; lowStock: number; outOfStock: number; expired: number; inventoryValue: number }; suppliers: Supplier[] };

const initialForm = { id: "", name: "", genericName: "", category: "General", dosage: "Standard", stock: 0, minStock: 10, maxStock: 50, supplierId: "", supplier: "", unitPrice: 0, expiryDate: "", batchNumber: "", location: "Main pharmacy store", reorderLevel: 10, notes: "" };

export default function PharmacyInventoryPage() {
  const [data, setData] = useState<InventoryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);

  const fetchInventory = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    try {
      const res = await fetch(`/api/pharmacy/inventory?search=${encodeURIComponent(search)}&status=${status}&category=${encodeURIComponent(category)}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load inventory");
      setData(await res.json());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { fetchInventory(); }, [status, category]);

  const categories = useMemo(() => Array.from(new Set((data?.items || []).map((item) => item.category))), [data]);

  const submitForm = async () => {
    setSaving(true);
    try {
      const method = form.id ? "PATCH" : "POST";
      const url = form.id ? `/api/pharmacy/inventory/${form.id}` : "/api/pharmacy/inventory";
      await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      setShowForm(false);
      setForm(initialForm);
      await fetchInventory(true);
    } finally {
      setSaving(false);
    }
  };

  const deleteItem = async (id: string) => {
    await fetch(`/api/pharmacy/inventory/${id}`, { method: "DELETE" });
    await fetchInventory(true);
  };

  const stockTone = (value: string): "success" | "warning" | "destructive" | "neutral" => {
    if (value === "out-of-stock" || value === "expired") return "destructive";
    if (value === "low-stock") return "warning";
    if (value === "in-stock") return "success";
    return "neutral";
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Inventory Control"
        title="Pharmacy Inventory"
        subtitle="Live stock, expiry risk, supplier attribution, and fast item maintenance."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => fetchInventory(true)}>
              <RefreshCw className={refreshing ? "animate-spin" : undefined} />
              Refresh
            </Button>
            <Button size="sm" onClick={() => { setForm(initialForm); setShowForm(true); }}>
              <Plus />
              Add Medication
            </Button>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-5">
        <StatCard title="Total items" value={data?.stats.total ?? 0} tone="primary" />
        <StatCard title="Low stock" value={data?.stats.lowStock ?? 0} tone="warning" />
        <StatCard title="Out of stock" value={data?.stats.outOfStock ?? 0} tone="destructive" />
        <StatCard title="Expired" value={data?.stats.expired ?? 0} tone="destructive" />
        <StatCard title="Inventory value" value={`$${(data?.stats.inventoryValue ?? 0).toFixed(2)}`} tone="success" />
      </div>

      <SectionCard title="Inventory filters" description="Search stock items and narrow by status or category.">
        <div className="grid gap-3 lg:grid-cols-[1fr_180px_180px]">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search medication"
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
            <option value="in-stock">In stock</option>
            <option value="low-stock">Low stock</option>
            <option value="out-of-stock">Out of stock</option>
            <option value="expired">Expired</option>
          </select>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by category"
            className="h-11 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none"
          >
            <option value="all">All categories</option>
            {categories.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>
      </SectionCard>

      {showForm && (
        <SectionCard
          title={form.id ? "Edit medication" : "Add medication"}
          description="Maintain stock levels, supplier attribution, and expiry details."
        >
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {[
              ["name", "Medication name"], ["genericName", "Generic name"], ["category", "Category"], ["dosage", "Dosage"], ["batchNumber", "Batch number"], ["location", "Location"], ["supplier", "Supplier name"], ["expiryDate", "Expiry date"],
            ].map(([key, label]) => (
              <div key={String(key)} className="space-y-2">
                <Label htmlFor={`inventory-${key}`}>{label}</Label>
                <Input
                  id={`inventory-${key}`}
                  type={key === "expiryDate" ? "date" : "text"}
                  value={(form as any)[key]}
                  onChange={(e) => setForm((s) => ({ ...s, [key]: e.target.value }))}
                  placeholder={String(label)}
                />
              </div>
            ))}
            {["stock", "minStock", "maxStock", "unitPrice", "reorderLevel"].map((key) => (
              <div key={key} className="space-y-2">
                <Label htmlFor={`inventory-${key}`} className="capitalize">{key}</Label>
                <Input
                  id={`inventory-${key}`}
                  type="number"
                  value={(form as any)[key]}
                  onChange={(e) => setForm((s) => ({ ...s, [key]: Number(e.target.value) || 0 }))}
                  placeholder={key}
                />
              </div>
            ))}
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShowForm(false)}>Close</Button>
            <Button disabled={saving || !form.name} onClick={submitForm}>
              {saving ? "Saving..." : form.id ? "Update" : "Create"}
            </Button>
          </div>
        </SectionCard>
      )}

      <SectionCard title="Stock items" description="Current medication inventory across the pharmacy." flush>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-[0.2em] text-muted-foreground"><tr><th className="px-4 py-3">Medication</th><th className="px-4 py-3">Stock</th><th className="px-4 py-3">Supplier</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Actions</th></tr></thead>
            <tbody className="divide-y divide-border">
              {loading ? <tr><td colSpan={5} className="px-4 py-10 text-center"><Loader2 className="mx-auto size-5 animate-spin text-primary" /></td></tr> : null}
              {!loading && data?.items.filter((item) => !search || item.name.toLowerCase().includes(search.toLowerCase()) || item.genericName.toLowerCase().includes(search.toLowerCase())).map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-4"><p className="font-medium text-foreground">{item.name}</p><p className="text-xs text-muted-foreground">{item.genericName} - {item.category}</p></td>
                  <td className="px-4 py-4"><p className="font-medium text-foreground">{item.stock}</p><p className="text-xs text-muted-foreground">Min {item.minStock} / Max {item.maxStock}</p></td>
                  <td className="px-4 py-4 text-sm text-muted-foreground">{item.supplier}</td>
                  <td className="px-4 py-4"><StatusPill tone={stockTone(item.status)}>{item.status}</StatusPill></td>
                  <td className="px-4 py-4">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => { setForm({ ...initialForm, ...item, supplierId: item.supplierId || "", expiryDate: item.expiryDate ? item.expiryDate.slice(0, 10) : "" }); setShowForm(true); }}
                      >
                        <Pencil />
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => deleteItem(item.id)}
                        className="border-destructive/30 bg-destructive-soft text-destructive-soft-foreground hover:bg-destructive/20"
                      >
                        <Trash2 />
                        Delete
                      </Button>
                      {item.status !== "in-stock" ? (
                        <span className="inline-flex items-center gap-1 text-xs text-warning-soft-foreground">
                          <AlertTriangle className="size-3.5" />
                          Needs attention
                        </span>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
