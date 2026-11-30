"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, Clock3, Syringe } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

type Payload = { vaccinations: Array<{ id: string; childId: string; childName: string; vaccineName: string; vaccineType: string; scheduledDate: string; administeredDate?: string | null; status: string; administeredBy?: string | null; location?: string | null; nextDueDate?: string | null; notes?: string | null }>; children: Array<{ id: string; firstName: string; lastName: string }>; schedule: Array<{ vaccineName: string; recommendedAges: string[]; description: string; required: boolean }>; summary: { total: number; completed: number; upcoming: number; overdue: number } };

const STATUS_TONES: Record<string, "success" | "warning" | "info" | "destructive" | "neutral"> = {
  completed: "success",
  scheduled: "info",
  upcoming: "info",
  overdue: "destructive",
};

export default function GuardianVaccinationsPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const slug = params?.slug as string;
  const [data, setData] = useState<Payload | null>(null);
  const [childId, setChildId] = useState(searchParams.get("childId") || "all");
  const [status, setStatus] = useState("all");
  useEffect(() => { fetch(`/api/tenant/${slug}/guardian/vaccinations`, { cache: "no-store", credentials: "include" }).then((res) => res.json()).then(setData); }, [slug]);
  const vaccinations = useMemo(() => (data?.vaccinations || []).filter((item) => (childId === "all" || item.childId === childId) && (status === "all" || item.status === status)), [childId, data?.vaccinations, status]);
  if (!data) return <div className="flex min-h-64 items-center justify-center rounded-2xl border border-border bg-card text-sm text-muted-foreground">Loading vaccination records...</div>;

  const selectClass = "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Immunizations"
        title="Immunization coverage and schedules"
        subtitle="Track scheduled, completed, and overdue immunizations across linked profiles."
      />

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard title="Total" value={data.summary.total} icon={Syringe} tone="primary" />
        <StatCard title="Completed" value={data.summary.completed} icon={CheckCircle2} tone="success" />
        <StatCard title="Upcoming" value={data.summary.upcoming} icon={Clock3} tone="info" />
        <StatCard title="Overdue" value={data.summary.overdue} icon={AlertTriangle} tone="destructive" />
      </div>

      <SectionCard title="Filters" description="Narrow the immunization list" contentClassName="p-4">
        <div className="grid gap-3 md:grid-cols-2">
          <select value={childId} onChange={(e) => setChildId(e.target.value)} className={selectClass}>
            <option value="all">All children</option>
            {data.children.map((item) => <option key={item.id} value={item.id}>{[item.firstName, item.lastName].filter(Boolean).join(" ")}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={selectClass}>
            <option value="all">All statuses</option>
            <option value="completed">Completed</option>
            <option value="scheduled">Scheduled</option>
            <option value="upcoming">Upcoming</option>
            <option value="overdue">Overdue</option>
          </select>
        </div>
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <SectionCard title="Immunization records" description={`${vaccinations.length} entr${vaccinations.length === 1 ? "y" : "ies"} in this view`} leadIcon={<Syringe className="h-4 w-4" />}>
          <div className="space-y-3">
            {vaccinations.map((item) => (
              <div key={item.id} className="rounded-xl border border-border bg-background p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-foreground">{item.vaccineName}</p>
                    <p className="text-sm text-muted-foreground">{item.childName} • {item.vaccineType}</p>
                  </div>
                  <StatusPill tone={STATUS_TONES[item.status] || "neutral"} withDot className="capitalize">{item.status}</StatusPill>
                </div>
                <div className="mt-3 grid gap-2 text-sm text-muted-foreground md:grid-cols-2">
                  <p>Scheduled: {new Date(item.scheduledDate).toLocaleDateString()}</p>
                  <p>Administered: {item.administeredDate ? new Date(item.administeredDate).toLocaleDateString() : "Pending"}</p>
                  <p>Next due: {item.nextDueDate ? new Date(item.nextDueDate).toLocaleDateString() : "-"}</p>
                </div>
              </div>
            ))}
            {vaccinations.length === 0 ? <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No immunizations matched the current filters.</p> : null}
          </div>
        </SectionCard>

        <SectionCard title="Routine schedule" description="Recommended immunization windows" leadIcon={<Clock3 className="h-4 w-4" />}>
          <div className="space-y-3">
            {data.schedule.map((item) => (
              <div key={item.vaccineName} className="rounded-xl border border-border bg-background p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-medium text-foreground">{item.vaccineName}</p>
                  {item.required ? <StatusPill tone="info">Required</StatusPill> : null}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">{item.recommendedAges.join(", ")}</p>
                <p className="mt-1 text-sm text-muted-foreground">{item.description}</p>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
