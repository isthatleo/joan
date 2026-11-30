"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Activity, Flag, HeartPulse, PlusCircle, RefreshCw, ShieldAlert, ThermometerSun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatCard } from "@/components/StatCard";
import { DashboardDefinitionList, DashboardStatusBadge } from "@/components/zyraos-dashboard";

type HealthData = {
  latestVitals: { temperature?: string | null; bloodPressure?: string | null; heartRate?: string | null; respiratoryRate?: string | null; oxygenSaturation?: string | null; painScore?: number | null; recordedAt?: string | null; notes?: string | null } | null;
  vitalsHistory: Array<{ id: string; temperature?: string | null; bloodPressure?: string | null; heartRate?: string | null; oxygenSaturation?: string | null; recordedAt?: string | null }>;
  metrics: Array<{ key: string; label: string; value: string; unit: string; status: string }>;
  goals: Array<{ id: string; title: string; target: string; unit: string; current: string; deadline?: string | null; status: string }>;
  symptoms: Array<{ id: string; symptom: string; severity: number; notes?: string | null; recordedAt: string }>;
  allergies: string[];
  conditions: string[];
  currency: string;
};

export default function MyHealthPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [data, setData] = useState<HealthData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [goalForm, setGoalForm] = useState({ title: "", target: "", unit: "", current: "0", deadline: "" });
  const [symptomForm, setSymptomForm] = useState({ symptom: "", severity: 3, notes: "" });

  async function loadData(showSpinner = true) {
    if (showSpinner) setRefreshing(true);
    try {
      const response = await fetch(`/api/tenant/${slug}/patient/health`, { cache: "no-store", credentials: "include" });
      if (!response.ok) throw new Error("Failed to load health data");
      setData(await response.json());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadData();
    const timer = window.setInterval(() => loadData(false), 20000);
    return () => window.clearInterval(timer);
  }, [slug]);

  async function addGoal() {
    if (!goalForm.title || !goalForm.target || !goalForm.unit) return;
    await fetch(`/api/tenant/${slug}/patient/health/goals`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(goalForm),
    });
    setGoalForm({ title: "", target: "", unit: "", current: "0", deadline: "" });
    await loadData(false);
  }

  async function addSymptom() {
    if (!symptomForm.symptom) return;
    await fetch(`/api/tenant/${slug}/patient/health/symptoms`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(symptomForm),
    });
    setSymptomForm({ symptom: "", severity: 3, notes: "" });
    await loadData(false);
  }

  const latest = data?.latestVitals;
  const cards = useMemo(() => [
    { label: "Temperature", value: latest?.temperature || "--", icon: ThermometerSun },
    { label: "Blood Pressure", value: latest?.bloodPressure || "--", icon: Activity },
    { label: "Heart Rate", value: latest?.heartRate || "--", icon: HeartPulse },
    { label: "Oxygen Saturation", value: latest?.oxygenSaturation || "--", icon: ShieldAlert },
  ], [latest]);

  if (loading || !data) {
    return (
      <div className="flex min-h-64 items-center justify-center p-4">
        <SectionCard title="My Health" description="Loading health workspace...">
          <p className="text-sm text-muted-foreground">Loading health workspace...</p>
        </SectionCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="My Health"
        title="Vitals, goals, and symptom tracking"
        subtitle="Updates here are fed from nurse-recorded vitals and your own health tracking entries."
        actions={
          <Button size="sm" onClick={() => loadData()}>
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <StatCard key={card.label} title={card.label} value={card.value} icon={card.icon} tone="primary" />
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.35fr_1fr]">
        <div className="space-y-6">
          <SectionCard title="Vital sign history" description="Nurse-recorded measurements from recent visits." flush>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Recorded</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Temperature</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Blood Pressure</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">Heart Rate</th>
                    <th className="whitespace-nowrap px-4 py-3 font-medium">SpO2</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.vitalsHistory.map((vital) => (
                    <tr key={vital.id}>
                      <td className="whitespace-nowrap px-4 py-3 text-foreground">{vital.recordedAt ? new Date(vital.recordedAt).toLocaleString() : "-"}</td>
                      <td className="whitespace-nowrap px-4 py-3">{vital.temperature || "-"}</td>
                      <td className="whitespace-nowrap px-4 py-3">{vital.bloodPressure || "-"}</td>
                      <td className="whitespace-nowrap px-4 py-3">{vital.heartRate || "-"}</td>
                      <td className="whitespace-nowrap px-4 py-3">{vital.oxygenSaturation || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <SectionCard title="Health goals" description="Track targets and progress you want to maintain." leadIcon={<Flag className="h-4 w-4" />}>
            <div className="space-y-5">
              <div className="grid gap-3 lg:grid-cols-2">
                <Input value={goalForm.title} onChange={(e) => setGoalForm((current) => ({ ...current, title: e.target.value }))} placeholder="Goal title" aria-label="Goal title" />
                <Input value={goalForm.target} onChange={(e) => setGoalForm((current) => ({ ...current, target: e.target.value }))} placeholder="Target" aria-label="Goal target" />
                <Input value={goalForm.unit} onChange={(e) => setGoalForm((current) => ({ ...current, unit: e.target.value }))} placeholder="Unit" aria-label="Goal unit" />
                <Input type="date" value={goalForm.deadline} onChange={(e) => setGoalForm((current) => ({ ...current, deadline: e.target.value }))} aria-label="Goal deadline" />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={addGoal}>
                  <PlusCircle className="h-4 w-4" />
                  Add goal
                </Button>
              </div>
              <div className="space-y-3">
                {data.goals.length === 0 ? <p className="text-sm text-muted-foreground">No goals logged yet.</p> : data.goals.map((goal) => (
                  <div key={goal.id} className="min-w-0 rounded-xl border border-border bg-background/70 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p className="break-words font-medium text-foreground">{goal.title}</p>
                      <DashboardStatusBadge status={goal.status} />
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">Target: {goal.target} {goal.unit}</p>
                  </div>
                ))}
              </div>
            </div>
          </SectionCard>
        </div>

        <div className="space-y-6">
          <SectionCard title="Symptom log" description="Record how you feel between visits.">
            <div className="space-y-3">
              <Input value={symptomForm.symptom} onChange={(e) => setSymptomForm((current) => ({ ...current, symptom: e.target.value }))} placeholder="Symptom" aria-label="Symptom" />
              <select
                aria-label="Symptom severity"
                value={symptomForm.severity}
                onChange={(e) => setSymptomForm((current) => ({ ...current, severity: Number(e.target.value) }))}
                className="h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
              >
                {[1,2,3,4,5].map((value) => <option key={value} value={value}>Severity {value}</option>)}
              </select>
              <Textarea value={symptomForm.notes} onChange={(e) => setSymptomForm((current) => ({ ...current, notes: e.target.value }))} placeholder="Notes" aria-label="Symptom notes" className="min-h-24" />
              <div className="flex flex-wrap gap-2">
                <Button onClick={addSymptom}>Log symptom</Button>
              </div>
            </div>
            <div className="mt-5 space-y-3">
              {data.symptoms.length === 0 ? <p className="text-sm text-muted-foreground">No symptoms logged.</p> : data.symptoms.map((symptom) => (
                <div key={symptom.id} className="min-w-0 rounded-xl border border-border bg-background/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="break-words font-medium text-foreground">{symptom.symptom}</p>
                    <span className="rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-1 text-xs font-medium text-amber-700 dark:text-amber-300">Severity {symptom.severity}</span>
                  </div>
                  <p className="mt-2 break-words text-sm text-muted-foreground">{symptom.notes || "No notes added"}</p>
                  <p className="mt-2 text-xs text-muted-foreground">{new Date(symptom.recordedAt).toLocaleString()}</p>
                </div>
              ))}
            </div>
          </SectionCard>

          <SectionCard title="Recorded risks" description="Conditions and allergies on file.">
            <DashboardDefinitionList
              items={[
                { label: "Conditions", value: data.conditions.join(", ") || "No conditions recorded" },
                { label: "Allergies", value: data.allergies.join(", ") || "No allergies recorded" },
              ]}
            />
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
