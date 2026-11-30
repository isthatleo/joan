"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AlertTriangle, Loader2, Plus, RefreshCw, ShieldAlert, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatCard } from "@/components/StatCard";
import { StatusPill } from "@/components/StatusPill";

type InteractionRule = { id: string; medicationA: string; medicationB: string; severity: string; effect: string; recommendation: string; active?: boolean };
type InteractionPayload = { interactions: InteractionRule[]; activeRisks: Array<{ id: string; patientName: string; severity: string; effect: string; recommendation: string; medications: string[] }>; stats: { configuredRules: number; criticalRules: number; activeRisks: number; severeActiveRisks: number } };

export default function PharmacyDrugInteractionsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [data, setData] = useState<InteractionPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ medicationA: "", medicationB: "", severity: "moderate", effect: "", recommendation: "", source: "" });
  const [error, setError] = useState<string | null>(null); // Add state for error message

  const fetchData = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError(null); // Clear previous errors
    try {
      const res = await fetch(`/api/tenant/${slug}/pharmacy/drug-interactions`, { cache: "no-store" });
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({ error: "Unknown error" }));
        throw new Error(errorData.error || "Failed to load interactions");
      }
      setData(await res.json());
    } catch (fetchError: any) { // Catch the error and set it
      setError(fetchError.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { if (slug) fetchData(); }, [slug]);

  const submit = async () => {
    await fetch(`/api/tenant/${slug}/pharmacy/drug-interactions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    setShowForm(false);
    setForm({ medicationA: "", medicationB: "", severity: "moderate", effect: "", recommendation: "", source: "" });
    await fetchData(true);
  };

  const remove = async (id: string) => {
    await fetch(`/api/tenant/${slug}/pharmacy/drug-interactions`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    await fetchData(true);
  };

  const severityTone = (severity: string): "success" | "warning" | "destructive" | "neutral" => {
    const value = severity.toLowerCase();
    if (value.includes("contrain") || value.includes("critical") || value.includes("major")) return "destructive";
    if (value.includes("moderate")) return "warning";
    if (value.includes("minor")) return "success";
    return "neutral";
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Medication Safety"
        title="Drug Interactions"
        subtitle="Maintain the tenant interaction ruleset and review live risks against active prescriptions."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => fetchData(true)}>
              <RefreshCw className={refreshing ? "animate-spin" : undefined} />
              Refresh
            </Button>
            <Button size="sm" onClick={() => setShowForm((v) => !v)}>
              <Plus />
              Add Rule
            </Button>
          </>
        }
      />

      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-soft-foreground">
          {error}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard title="Configured" value={data?.stats.configuredRules ?? 0} tone="primary" />
        <StatCard title="Critical rules" value={data?.stats.criticalRules ?? 0} tone="destructive" />
        <StatCard title="Active risks" value={data?.stats.activeRisks ?? 0} tone="warning" />
        <StatCard title="Severe risks" value={data?.stats.severeActiveRisks ?? 0} tone="warning" />
      </div>

      {showForm ? (
        <SectionCard title="New interaction rule" description="Define a medication pair and the recommended response.">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="medicationA">Medication A</Label>
              <Input id="medicationA" value={form.medicationA} onChange={(e) => setForm((s) => ({ ...s, medicationA: e.target.value }))} placeholder="Medication A" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="medicationB">Medication B</Label>
              <Input id="medicationB" value={form.medicationB} onChange={(e) => setForm((s) => ({ ...s, medicationB: e.target.value }))} placeholder="Medication B" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="severity">Severity</Label>
              <select
                id="severity"
                value={form.severity}
                onChange={(e) => setForm((s) => ({ ...s, severity: e.target.value }))}
                className="h-8 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none"
              >
                <option value="minor">Minor</option>
                <option value="moderate">Moderate</option>
                <option value="major">Major</option>
                <option value="contraindicated">Contraindicated</option>
              </select>
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="effect">Clinical effect</Label>
              <Input id="effect" value={form.effect} onChange={(e) => setForm((s) => ({ ...s, effect: e.target.value }))} placeholder="Clinical effect" />
            </div>
            <div className="space-y-2 md:col-span-2 xl:col-span-3">
              <Label htmlFor="recommendation">Recommendation</Label>
              <Input id="recommendation" value={form.recommendation} onChange={(e) => setForm((s) => ({ ...s, recommendation: e.target.value }))} placeholder="Recommendation" />
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShowForm(false)}>Close</Button>
            <Button onClick={submit}>Save rule</Button>
          </div>
        </SectionCard>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Configured Rules" description="Tenant-level interaction rules currently in effect." leadIcon={<ShieldAlert className="size-4" />}>
          <div className="space-y-3">
            {loading ? (
              <div className="py-8 text-center"><Loader2 className="mx-auto size-5 animate-spin text-primary" /></div>
            ) : data?.interactions.length ? data.interactions.map((item) => (
              <div key={item.id} className="rounded-xl border border-border bg-background p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-foreground">{item.medicationA} + {item.medicationB}</p>
                      <StatusPill tone={severityTone(item.severity)}>{item.severity}</StatusPill>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{item.effect}</p>
                    <p className="mt-2 text-xs text-muted-foreground">{item.recommendation}</p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => remove(item.id)} className="border-destructive/30 bg-destructive-soft text-destructive-soft-foreground hover:bg-destructive/20">
                    <Trash2 />
                    Delete
                  </Button>
                </div>
              </div>
            )) : <p className="text-sm text-muted-foreground">No interaction rules configured.</p>}
          </div>
        </SectionCard>

        <SectionCard title="Live Risk Matches" description="Current prescription combinations flagged by the ruleset." leadIcon={<AlertTriangle className="size-4" />}>
          <div className="space-y-3">
            {loading ? (
              <div className="py-8 text-center"><Loader2 className="mx-auto size-5 animate-spin text-primary" /></div>
            ) : data?.activeRisks.length ? data.activeRisks.map((risk) => (
              <div key={risk.id} className="rounded-xl border border-border bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-foreground">{risk.patientName}</p>
                  <StatusPill tone={severityTone(risk.severity)}>{risk.severity}</StatusPill>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{risk.medications.join(" + ")}</p>
                <p className="mt-2 text-sm text-foreground">{risk.effect}</p>
                <p className="mt-2 text-xs text-muted-foreground">{risk.recommendation}</p>
              </div>
            )) : <p className="text-sm text-muted-foreground">No active interaction matches.</p>}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
