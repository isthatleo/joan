"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader, SectionCard } from "@/components/ui";
import { emptyPlan, normalizePlanPayload, PlanForm, type PlanFormValue } from "../plan-form";

export default function NewSubscriptionPlanPage() {
  const router = useRouter();
  const [form, setForm] = useState<PlanFormValue>(emptyPlan);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/subscription-plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(normalizePlanPayload(form)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Failed to create plan");
      router.push(`/tenants/subscription-plans/${data.plan.id}`);
    } catch (err: any) {
      setError(err?.message || "Failed to create plan");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        eyebrow="PLATFORM / SUBSCRIPTIONS"
        title="Create Subscription Plan"
        subtitle="Define pricing, limits, modules, and feature entitlements for tenant provisioning."
        actions={
          <Link href="/tenants/subscription-plans" className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground shadow-sm transition hover:bg-muted">
            <ArrowLeft className="size-4" /> Back to plans
          </Link>
        }
      />

      <SectionCard title="Plan Configuration" description="Catalog values are advisory and do not restrict tenant usage.">
        {error && <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
        <form onSubmit={submit}>
          <PlanForm value={form} onChange={setForm} submitting={submitting} submitLabel="Create Plan" />
        </form>
      </SectionCard>
    </div>
  );
}
