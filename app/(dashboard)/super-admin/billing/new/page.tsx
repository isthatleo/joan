"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Loader2, Plus, Send, Trash2 } from "lucide-react";
import { PageHeader, SectionCard, StatusPill } from "@/components/ui";

type TenantOption = {
  id: string;
  name: string;
  slug: string;
  plan: string;
  contactEmail?: string | null;
  isActive: boolean;
};

type PlanOption = {
  id: string;
  name: string;
  code: string;
  currency: string;
  monthlyPrice: string;
};

type LineItem = {
  description: string;
  quantity: string;
  unitPrice: string;
};

const today = new Date().toISOString().slice(0, 10);
const dueDefault = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

function statusTone(status: string): "success" | "warning" | "destructive" | "neutral" | "info" {
  const normalized = status.toLowerCase();
  if (normalized === "paid" || normalized === "settled") return "success";
  if (["open", "sent", "pending", "due"].includes(normalized)) return "warning";
  if (["overdue", "void", "voided", "failed"].includes(normalized)) return "destructive";
  return "info";
}

export default function NewPlatformInvoicePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [tenants, setTenants] = useState<TenantOption[]>([]);
  const [plans, setPlans] = useState<PlanOption[]>([]);
  const [form, setForm] = useState({
    tenantId: "",
    planId: "",
    status: "sent",
    currency: "USD",
    billingEmail: "",
    billingName: "",
    dueAt: dueDefault,
    periodStart: today,
    periodEnd: dueDefault,
    tax: "0",
    notes: "",
    kind: "monthly_fee",
  });
  const [lineItems, setLineItems] = useState<LineItem[]>([
    { description: "Monthly platform subscription", quantity: "1", unitPrice: "0" },
  ]);

  useEffect(() => {
    async function load() {
      setError("");
      try {
        const res = await fetch("/api/super-admin/billing", { cache: "no-store", credentials: "include" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Failed to load billing options");
        setTenants((data.tenants || []).filter((tenant: TenantOption) => tenant.isActive));
        setPlans(data.plans || []);
      } catch (err: any) {
        setError(err?.message || "Failed to load billing options");
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  const selectedTenant = tenants.find((tenant) => tenant.id === form.tenantId);
  const selectedPlan = plans.find((plan) => plan.id === form.planId);
  const subtotal = useMemo(() => lineItems.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0), 0), [lineItems]);
  const total = subtotal + Number(form.tax || 0);

  function applyTenant(tenantId: string) {
    const tenant = tenants.find((item) => item.id === tenantId);
    setForm((current) => ({
      ...current,
      tenantId,
      billingName: tenant?.name || current.billingName,
      billingEmail: tenant?.contactEmail || current.billingEmail,
    }));
  }

  function applyPlan(planId: string) {
    const plan = plans.find((item) => item.id === planId);
    setForm((current) => ({
      ...current,
      planId,
      currency: plan?.currency || current.currency,
    }));
    if (plan) {
      setLineItems([{ description: `${plan.name} monthly subscription`, quantity: "1", unitPrice: String(plan.monthlyPrice || "0") }]);
    }
  }

  async function submit() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/super-admin/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...form,
          planId: form.planId || null,
          dueAt: form.dueAt,
          periodStart: form.periodStart || null,
          periodEnd: form.periodEnd || null,
          tax: Number(form.tax || 0),
          lineItems: lineItems.map((item) => ({
            description: item.description,
            quantity: Number(item.quantity || 0),
            unitPrice: Number(item.unitPrice || 0),
          })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Failed to create invoice");
      router.push(`/super-admin/billing/invoices/${data.invoice.id}`);
    } catch (err: any) {
      setError(err?.message || "Failed to create invoice");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[420px] items-center justify-center rounded-2xl border border-border bg-card shadow-sm">
        <Loader2 className="size-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        eyebrow="PLATFORM / BILLING"
        title="Create Platform Invoice"
        subtitle="Issue monthly fees, subscriptions, retainers, setup fees, and maintenance invoices to tenants."
        actions={
          <>
            <Link href="/super-admin/billing" className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground">
              <ArrowLeft className="size-4" /> Back to billing
            </Link>
            <button disabled={saving || !form.tenantId || !lineItems.length} onClick={submit} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-60">
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Create & Send
            </button>
          </>
        }
      />

      {error && <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>}

      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-6">
          <SectionCard title="Recipient & Billing Terms" description="Tenant, plan link, and billing metadata.">
            <div className="grid gap-4 md:grid-cols-2">
              <label className="text-sm font-medium">
                Tenant
                <select value={form.tenantId} onChange={(event) => applyTenant(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                  <option value="">Select tenant</option>
                  {tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name} ({tenant.slug})</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">
                Linked plan
                <select value={form.planId} onChange={(event) => applyPlan(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                  <option value="">No plan link</option>
                  {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
                </select>
              </label>
              <Input label="Billing name" value={form.billingName} onChange={(value) => setForm((current) => ({ ...current, billingName: value }))} />
              <Input label="Billing email" value={form.billingEmail} onChange={(value) => setForm((current) => ({ ...current, billingEmail: value }))} />
              <Input label="Currency" value={form.currency} onChange={(value) => setForm((current) => ({ ...current, currency: value.toUpperCase() }))} />
              <label className="text-sm font-medium">
                Invoice type
                <select value={form.kind} onChange={(event) => setForm((current) => ({ ...current, kind: event.target.value }))} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                  <option value="monthly_fee">Monthly fee</option>
                  <option value="subscription">Subscription</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="retainer">Retainer</option>
                  <option value="setup_fee">Setup fee</option>
                  <option value="custom">Custom</option>
                </select>
              </label>
              <Input label="Due date" type="date" value={form.dueAt} onChange={(value) => setForm((current) => ({ ...current, dueAt: value }))} />
              <Input label="Tax" type="number" value={form.tax} onChange={(value) => setForm((current) => ({ ...current, tax: value }))} />
            </div>
            <label className="mt-4 block text-sm font-medium">
              Notes
              <textarea value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} className="mt-1 min-h-24 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
            </label>
          </SectionCard>

          <SectionCard
            title="Line Items"
            description="Charges included on this invoice."
            actions={
              <button onClick={() => setLineItems((items) => [...items, { description: "", quantity: "1", unitPrice: "0" }])} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted">
                <Plus className="size-4" /> Add item
              </button>
            }
          >
            <div className="flex flex-col gap-3">
              {lineItems.map((item, index) => (
                <div key={index} className="grid gap-3 rounded-xl border border-border bg-muted/20 p-3 md:grid-cols-[1fr_100px_140px_40px]">
                  <Input label="Description" value={item.description} onChange={(value) => setLineItems((items) => items.map((line, i) => i === index ? { ...line, description: value } : line))} />
                  <Input label="Qty" type="number" value={item.quantity} onChange={(value) => setLineItems((items) => items.map((line, i) => i === index ? { ...line, quantity: value } : line))} />
                  <Input label="Unit price" type="number" value={item.unitPrice} onChange={(value) => setLineItems((items) => items.map((line, i) => i === index ? { ...line, unitPrice: value } : line))} />
                  <button onClick={() => setLineItems((items) => items.filter((_, i) => i !== index))} className="mt-6 inline-flex h-10 items-center justify-center rounded-lg border border-border text-destructive transition hover:bg-destructive/10">
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          </SectionCard>
        </div>

        <SectionCard title="Invoice Preview" description="Live totals before sending.">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Recipient</p>
          <h2 className="mt-2 text-xl font-semibold tabular-nums text-foreground">{selectedTenant?.name || "No tenant selected"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{selectedPlan?.name || "Manual invoice"}</p>
          <div className="mt-6 flex flex-col gap-3 text-sm">
            <Row label="Subtotal" value={money(form.currency, subtotal)} />
            <Row label="Tax" value={money(form.currency, Number(form.tax || 0))} />
            <Row label="Total" value={money(form.currency, total)} prominent />
            <Row label="Due" value={form.dueAt || "-"} />
            <div className="flex items-center justify-between gap-4 border-b border-border pb-2">
              <span className="text-muted-foreground">Status</span>
              <StatusPill tone={statusTone(form.status)} withDot>{form.status}</StatusPill>
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}

function money(currency: string, value: number) {
  return new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "USD", maximumFractionDigits: 2 }).format(value || 0);
}

function Input({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  return (
    <label className="text-sm font-semibold">
      {label}
      <input type={type} value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
    </label>
  );
}

function Row({ label, value, prominent = false }: { label: string; value: string; prominent?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 border-b border-border pb-2 ${prominent ? "bg-primary-soft/40 text-base font-semibold text-primary-soft-foreground tabular-nums" : "text-foreground tabular-nums"}`}>
      <span className="text-muted-foreground">{label}</span>
      <span>{value}</span>
    </div>
  );
}
