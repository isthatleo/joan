"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, CreditCard, Loader2, Plus, RefreshCw, ShieldCheck, Users, X } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

type Plan = {
  id: string;
  name: string;
  code: string;
  description?: string;
  currency: string;
  monthlyPrice: string;
  yearlyPrice: string;
  staffLimit: number;
  clientLimit: number;
  storageGb: number;
  features: string[];
  modules: string[];
  supportLevel: string;
  isActive: boolean;
  isDefault: boolean;
};

type Retainer = {
  id: string;
  name: string;
  code: string;
  description?: string;
  currency: string;
  monthly_fee: string;
  setup_fee: string;
  response_sla_hours: number;
  included_hours: number;
  overage_rate: string;
  features: string[];
  is_active: boolean;
  is_default: boolean;
  active_tenants: number;
};

const money = (currency: string, value: string | number) =>
  new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 0 }).format(Number(value || 0));

export default function SubscriptionPlansPage() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [retainers, setRetainers] = useState<Retainer[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingRetainer, setSavingRetainer] = useState(false);
  const [showRetainerForm, setShowRetainerForm] = useState(false);
  const [error, setError] = useState("");
  const [retainerForm, setRetainerForm] = useState({
    name: "",
    code: "",
    description: "",
    currency: "USD",
    monthlyFee: "0",
    setupFee: "0",
    responseSlaHours: "8",
    includedHours: "10",
    overageRate: "75",
    features: "Priority support\nMonthly reporting\nConfiguration advisory",
    isDefault: false,
  });

  async function loadPlans() {
    setLoading(true);
    setError("");
    try {
      const [res, retainerRes] = await Promise.all([
        fetch("/api/subscription-plans?includeInactive=true", { cache: "no-store", credentials: "include" }),
        fetch("/api/retainer-plans?includeInactive=true", { cache: "no-store", credentials: "include" }),
      ]);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Failed to load plans");
      const retainerData = await retainerRes.json().catch(() => ({}));
      if (!retainerRes.ok) throw new Error(retainerData?.error || "Failed to load retainer plans");
      setPlans(data.plans || []);
      setRetainers(retainerData.retainers || []);
    } catch (err: any) {
      setError(err?.message || "Failed to load plans");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadPlans(); }, []);

  const stats = useMemo(() => ({
    active: plans.filter((plan) => plan.isActive).length,
    staff: plans.reduce((sum, plan) => sum + Number(plan.staffLimit || 0), 0),
    clients: plans.reduce((sum, plan) => sum + Number(plan.clientLimit || 0), 0),
    retainers: retainers.filter((retainer) => retainer.is_active).length,
    retainedTenants: retainers.reduce((sum, retainer) => sum + Number(retainer.active_tenants || 0), 0),
  }), [plans, retainers]);

  async function createRetainer() {
    setSavingRetainer(true);
    setError("");
    try {
      const res = await fetch("/api/retainer-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...retainerForm,
          monthlyFee: Number(retainerForm.monthlyFee),
          setupFee: Number(retainerForm.setupFee),
          responseSlaHours: Number(retainerForm.responseSlaHours),
          includedHours: Number(retainerForm.includedHours),
          overageRate: Number(retainerForm.overageRate),
          features: retainerForm.features.split("\n").map((item) => item.trim()).filter(Boolean),
          isActive: true,
          sortOrder: retainers.length + 1,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Failed to create retainer plan");
      setShowRetainerForm(false);
      setRetainerForm({
        name: "",
        code: "",
        description: "",
        currency: "USD",
        monthlyFee: "0",
        setupFee: "0",
        responseSlaHours: "8",
        includedHours: "10",
        overageRate: "75",
        features: "Priority support\nMonthly reporting\nConfiguration advisory",
        isDefault: false,
      });
      await loadPlans();
    } catch (err: any) {
      setError(err?.message || "Failed to create retainer plan");
    } finally {
      setSavingRetainer(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        eyebrow="PLATFORM / SUBSCRIPTIONS"
        title="Subscription Plans"
        subtitle="Manage system plans, limits, modules, and tenant billing tiers."
        actions={
          <>
            <button onClick={loadPlans} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-sm font-medium text-foreground shadow-sm transition hover:bg-muted">
              <RefreshCw className="size-4" /> Refresh
            </button>
            <button onClick={() => setShowRetainerForm(true)} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-sm font-medium text-foreground shadow-sm transition hover:bg-muted">
              <ShieldCheck className="size-4" /> Add Retainer
            </button>
            <Link href="/tenants/subscription-plans/new" className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90">
              <Plus className="size-4" /> Add Plan
            </Link>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard title="Active plans" value={stats.active} subtitle="Published tiers" icon={CreditCard} tone="primary" />
        <StatCard title="Total staff capacity" value={stats.staff.toLocaleString()} subtitle="Across plans" icon={Users} tone="info" />
        <StatCard title="Total client capacity" value={stats.clients.toLocaleString()} subtitle="Across plans" icon={Users} tone="success" />
        <StatCard title="Retainers" value={stats.retainers} subtitle="Support packages" icon={ShieldCheck} tone="warning" />
        <StatCard title="Retained tenants" value={stats.retainedTenants} subtitle="Assigned workspaces" icon={Users} tone="neutral" />
      </div>

        {error && <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>}
        {showRetainerForm && (
          <SectionCard
            title="Create Retainer Package"
            description="Retainers are optional platform support packages tracked independently from subscription tiers."
            actions={
              <button onClick={() => setShowRetainerForm(false)} className="rounded-lg border border-border p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground"><X className="size-4" /></button>
            }
          >
            <div className="grid gap-3 md:grid-cols-2">
              <Input label="Name" value={retainerForm.name} onChange={(value) => setRetainerForm((form) => ({ ...form, name: value }))} />
              <Input label="Code" value={retainerForm.code} onChange={(value) => setRetainerForm((form) => ({ ...form, code: value }))} />
              <Input label="Monthly fee" type="number" value={retainerForm.monthlyFee} onChange={(value) => setRetainerForm((form) => ({ ...form, monthlyFee: value }))} />
              <Input label="Setup fee" type="number" value={retainerForm.setupFee} onChange={(value) => setRetainerForm((form) => ({ ...form, setupFee: value }))} />
              <Input label="Response SLA hours" type="number" value={retainerForm.responseSlaHours} onChange={(value) => setRetainerForm((form) => ({ ...form, responseSlaHours: value }))} />
              <Input label="Included support hours" type="number" value={retainerForm.includedHours} onChange={(value) => setRetainerForm((form) => ({ ...form, includedHours: value }))} />
              <Input label="Overage hourly rate" type="number" value={retainerForm.overageRate} onChange={(value) => setRetainerForm((form) => ({ ...form, overageRate: value }))} />
              <Input label="Currency" value={retainerForm.currency} onChange={(value) => setRetainerForm((form) => ({ ...form, currency: value.toUpperCase() }))} />
              <label className="md:col-span-2 text-sm font-semibold">
                Description
                <textarea value={retainerForm.description} onChange={(event) => setRetainerForm((form) => ({ ...form, description: event.target.value }))} className="mt-1 min-h-20 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
              </label>
              <label className="md:col-span-2 text-sm font-semibold">
                Features, one per line
                <textarea value={retainerForm.features} onChange={(event) => setRetainerForm((form) => ({ ...form, features: event.target.value }))} className="mt-1 min-h-28 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
              </label>
            </div>
            <div className="mt-4 flex justify-end">
              <button disabled={savingRetainer} onClick={createRetainer} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-60">
                {savingRetainer && <Loader2 className="size-4 animate-spin" />} Save Retainer
              </button>
            </div>
          </SectionCard>
        )}
        {loading ? (
          <div className="flex min-h-[360px] items-center justify-center rounded-2xl border border-border bg-card shadow-sm">
            <Loader2 className="size-6 animate-spin text-primary" />
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <div>
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Subscription Tiers</p>
              <div className="grid gap-4 lg:grid-cols-2">
                {plans.map((plan) => (
                  <Link key={plan.id} href={`/tenants/subscription-plans/${plan.id}`} className="group rounded-2xl border border-border bg-card p-5 shadow-sm transition hover:border-primary/40 hover:shadow-md">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-lg font-semibold tracking-tight text-foreground">{plan.name}</h2>
                          {plan.isDefault && <StatusPill tone="primary">Default</StatusPill>}
                          {!plan.isActive && <StatusPill tone="neutral">Inactive</StatusPill>}
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p>
                      </div>
                      <ArrowRight className="size-5 text-muted-foreground transition group-hover:translate-x-1 group-hover:text-primary" />
                    </div>
                    <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
                      <Mini label="Monthly" value={money(plan.currency, plan.monthlyPrice)} />
                      <Mini label="Staff" value={plan.staffLimit.toLocaleString()} />
                      <Mini label="Clients" value={plan.clientLimit.toLocaleString()} />
                      <Mini label="Storage" value={`${plan.storageGb.toLocaleString()}GB`} />
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {plan.features.slice(0, 5).map((feature) => (
                        <span key={feature} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                          <CheckCircle2 className="size-3 text-success" /> {feature}
                        </span>
                      ))}
                    </div>
                  </Link>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Retainer Packages</p>
              <div className="grid gap-4 lg:grid-cols-2">
                {retainers.map((retainer) => (
                  <Link key={retainer.id} href={`/tenants/subscription-plans/retainers/${retainer.id}`} className="rounded-2xl border border-border bg-card p-5 shadow-sm transition hover:border-primary/40 hover:shadow-md">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg font-semibold tracking-tight text-foreground">{retainer.name}</h3>
                          {retainer.is_default && <StatusPill tone="primary">Default</StatusPill>}
                          {!retainer.is_active && <StatusPill tone="neutral">Inactive</StatusPill>}
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{retainer.description}</p>
                      </div>
                      <ShieldCheck className="size-5 text-primary" />
                    </div>
                    <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
                      <Mini label="Monthly" value={money(retainer.currency, retainer.monthly_fee)} />
                      <Mini label="Setup" value={money(retainer.currency, retainer.setup_fee)} />
                      <Mini label="SLA" value={`${retainer.response_sla_hours}h`} />
                      <Mini label="Active tenants" value={String(retainer.active_tenants || 0)} />
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {(retainer.features || []).slice(0, 6).map((feature) => (
                        <span key={feature} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                          <CheckCircle2 className="size-3 text-success" /> {feature}
                        </span>
                      ))}
                    </div>
                    <p className="mt-4 text-xs text-muted-foreground">
                      Includes {retainer.included_hours} support hours. Overage: {money(retainer.currency, retainer.overage_rate)}/hour.
                    </p>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        )}
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg border border-border bg-muted/40 p-3"><p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p><p className="mt-1 font-semibold tabular-nums text-foreground">{value}</p></div>;
}

function Input({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  return (
    <label className="text-sm font-semibold">
      {label}
      <input type={type} value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
    </label>
  );
}
