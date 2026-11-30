"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Trash2 } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";
import { emptyPlan, normalizePlanPayload, PlanForm, type PlanFormValue } from "../plan-form";

type Invoice = { id: string; invoiceNumber: string; status: string; total: string; dueAt: string };

function toForm(plan: any): PlanFormValue {
  return {
    ...emptyPlan,
    name: plan.name || "",
    code: plan.code || "",
    description: plan.description || "",
    currency: plan.currency || "USD",
    monthlyPrice: String(plan.monthlyPrice || "0"),
    yearlyPrice: String(plan.yearlyPrice || "0"),
    staffLimit: String(plan.staffLimit || "0"),
    clientLimit: String(plan.clientLimit || "0"),
    storageGb: String(plan.storageGb || "0"),
    supportLevel: plan.supportLevel || "standard",
    billingCycle: plan.billingCycle || "monthly",
    isActive: Boolean(plan.isActive),
    isDefault: Boolean(plan.isDefault),
    features: Array.isArray(plan.features) ? plan.features : [],
    modules: Array.isArray(plan.modules) ? plan.modules : [],
  };
}

export default function SubscriptionPlanDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string;
  const [form, setForm] = useState<PlanFormValue>(emptyPlan);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/subscription-plans/${id}`, { cache: "no-store", credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Failed to load plan");
      setForm(toForm(data.plan));
      setInvoices(data.invoices || []);
    } catch (err: any) {
      setError(err?.message || "Failed to load plan");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { if (id) void load(); }, [id]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/subscription-plans/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(normalizePlanPayload(form)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Failed to update plan");
      setForm(toForm(data.plan));
    } catch (err: any) {
      setError(err?.message || "Failed to update plan");
    } finally {
      setSubmitting(false);
    }
  }

  async function deletePlan() {
    if (!confirm(`Deactivate and delete "${form.name}"? Existing invoices remain for audit history.`)) return;
    const res = await fetch(`/api/subscription-plans/${id}`, { method: "DELETE", credentials: "include" });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data?.error || "Failed to delete plan");
      return;
    }
    router.push("/tenants/subscription-plans");
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        eyebrow="PLATFORM / SUBSCRIPTIONS"
        title="Plan Details"
        subtitle="Edit pricing, entitlements, limits, and provisioning behavior."
        actions={
          <>
            <Link href="/tenants/subscription-plans" className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground shadow-sm transition hover:bg-muted">
              <ArrowLeft className="size-4" /> Back to plans
            </Link>
            <button onClick={deletePlan} className="inline-flex items-center gap-2 rounded-lg border border-destructive/30 px-3 py-2 text-sm font-medium text-destructive transition hover:bg-destructive/10">
              <Trash2 className="size-4" /> Delete
            </button>
          </>
        }
      />

      {loading ? (
        <div className="flex min-h-[360px] items-center justify-center rounded-2xl border border-border bg-card shadow-sm">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard title="Monthly price" value={`${form.currency} ${form.monthlyPrice}`} subtitle="Catalog amount" tone="primary" />
            <StatCard title="Annual price" value={`${form.currency} ${form.yearlyPrice}`} subtitle="Catalog amount" tone="info" />
            <StatCard title="Staff limit" value={form.staffLimit} subtitle="Advisory capacity" tone="success" />
            <StatCard title="Client limit" value={form.clientLimit} subtitle="Advisory capacity" tone="neutral" />
          </div>

          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <SectionCard
              title="Plan Configuration"
              description="Edit catalog pricing and entitlements."
              actions={
                <span className="flex flex-wrap items-center gap-2">
                  <StatusPill tone={form.isActive ? "success" : "neutral"} withDot>{form.isActive ? "Active" : "Inactive"}</StatusPill>
                  {form.isDefault && <StatusPill tone="primary">Default</StatusPill>}
                </span>
              }
            >
              {error && <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
              <form onSubmit={submit}>
                <PlanForm value={form} onChange={setForm} submitting={submitting} submitLabel="Save Changes" />
              </form>
            </SectionCard>

            <SectionCard title="Recent Plan Invoices" description="Audit history for this catalog tier">
              <div className="space-y-3">
                {invoices.length === 0 && <p className="text-sm text-muted-foreground">No invoices generated for this plan yet.</p>}
                {invoices.map((invoice) => (
                  <div key={invoice.id} className="rounded-lg border border-border p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-foreground">{invoice.invoiceNumber}</p>
                      <StatusPill tone={invoice.status.toLowerCase() === "paid" ? "success" : "warning"}>{invoice.status}</StatusPill>
                    </div>
                    <p className="mt-1 text-muted-foreground">{invoice.total} · due {new Date(invoice.dueAt).toLocaleDateString()}</p>
                  </div>
                ))}
              </div>
            </SectionCard>
          </div>
        </>
      )}
    </div>
  );
}
