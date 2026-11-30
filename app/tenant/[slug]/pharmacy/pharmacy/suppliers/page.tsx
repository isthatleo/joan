"use client";

import { useEffect, useState } from "react";
import { Building2, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatCard } from "@/components/StatCard";
import { StatusPill } from "@/components/StatusPill";

type Supplier = { id: string; name: string; email?: string | null; phone?: string | null; contactPerson?: string | null; address?: string | null; rating?: number | null; inventoryItems?: number; active?: boolean };
type SupplierPayload = { suppliers: Supplier[]; stats: { total: number; active: number; ratedHigh: number } };

export default function PharmacySuppliersPage() {
  const [data, setData] = useState<SupplierPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: "", contactPerson: "", email: "", phone: "", address: "", rating: 4, notes: "" });

  const fetchSuppliers = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    try {
      const res = await fetch("/api/pharmacy/suppliers", { cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load suppliers");
      setData(await res.json());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { fetchSuppliers(); }, []);

  const createSupplier = async () => {
    await fetch("/api/pharmacy/suppliers", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    setShowForm(false);
    setForm({ name: "", contactPerson: "", email: "", phone: "", address: "", rating: 4, notes: "" });
    await fetchSuppliers(true);
  };

  const remove = async (id: string) => {
    await fetch("/api/pharmacy/suppliers", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    await fetchSuppliers(true);
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Procurement"
        title="Suppliers"
        subtitle="Maintain the vendor roster that supports replenishment, stock alerts, and sourcing decisions."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => fetchSuppliers(true)}>
              <RefreshCw className={refreshing ? "animate-spin" : undefined} />
              Refresh
            </Button>
            <Button size="sm" onClick={() => setShowForm((v) => !v)}>
              <Plus />
              Add Supplier
            </Button>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard title="Total suppliers" value={data?.stats.total ?? 0} tone="primary" />
        <StatCard title="Active suppliers" value={data?.stats.active ?? 0} tone="success" />
        <StatCard title="Highly rated" value={data?.stats.ratedHigh ?? 0} tone="info" />
      </div>

      {showForm ? (
        <SectionCard title="Add supplier" description="Record vendor contact and rating details.">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="supplierName">Supplier name</Label>
              <Input id="supplierName" value={form.name} onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))} placeholder="Supplier name" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="contactPerson">Contact person</Label>
              <Input id="contactPerson" value={form.contactPerson} onChange={(e) => setForm((s) => ({ ...s, contactPerson: e.target.value }))} placeholder="Contact person" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" value={form.email} onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))} placeholder="Email" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">Phone</Label>
              <Input id="phone" value={form.phone} onChange={(e) => setForm((s) => ({ ...s, phone: e.target.value }))} placeholder="Phone" />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="address">Address</Label>
              <Input id="address" value={form.address} onChange={(e) => setForm((s) => ({ ...s, address: e.target.value }))} placeholder="Address" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="rating">Rating</Label>
              <Input
                id="rating"
                type="number"
                min={1}
                max={5}
                value={form.rating}
                onChange={(e) => setForm((s) => ({ ...s, rating: Number(e.target.value) || 4 }))}
              />
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShowForm(false)}>Close</Button>
            <Button onClick={createSupplier}>Save supplier</Button>
          </div>
        </SectionCard>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-2">
        {loading ? (
          <SectionCard className="col-span-full">
            <div className="py-16 text-center"><Loader2 className="mx-auto size-5 animate-spin text-primary" /></div>
          </SectionCard>
        ) : data?.suppliers.length ? data.suppliers.map((supplier) => (
          <SectionCard key={supplier.id}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Building2 className="size-4 text-primary" />
                  <p className="font-medium text-foreground">{supplier.name}</p>
                  {typeof supplier.active === "boolean" ? (
                    <StatusPill tone={supplier.active ? "success" : "neutral"} withDot>
                      {supplier.active ? "Active" : "Inactive"}
                    </StatusPill>
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{supplier.contactPerson || "No contact recorded"}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => remove(supplier.id)}
                className="border-destructive/30 bg-destructive-soft text-destructive-soft-foreground hover:bg-destructive/20"
              >
                <Trash2 />
                Delete
              </Button>
            </div>
            <div className="mt-4 grid gap-2 rounded-xl border border-border bg-background p-4 text-xs text-muted-foreground">
              <div>Email: {supplier.email || "-"}</div>
              <div>Phone: {supplier.phone || "-"}</div>
              <div>Inventory items linked: {supplier.inventoryItems || 0}</div>
              <div>Rating: {supplier.rating || "-"}/5</div>
            </div>
          </SectionCard>
        )) : (
          <SectionCard className="col-span-full">
            <p className="py-12 text-center text-sm text-muted-foreground">No suppliers recorded.</p>
          </SectionCard>
        )}
      </div>
    </div>
  );
}
