"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { CalendarDays, CheckCircle2, CircleX, ListChecks } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

type Appointment = { id: string; childId: string; childName: string; doctorName: string; date: string; time: string; type: string; status: string; reason: string; canReschedule: boolean; canCancel: boolean };
type Payload = { appointments: Appointment[]; stats: { total: number; upcoming: number; completed: number; cancelled: number } };

const STATUS_TONES: Record<string, "success" | "warning" | "info" | "destructive" | "neutral"> = {
  scheduled: "info",
  confirmed: "success",
  completed: "success",
  cancelled: "destructive",
};

export default function GuardianAppointmentsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [data, setData] = useState<Payload | null>(null);
  const [status, setStatus] = useState("all");

  async function load() {
    const response = await fetch(`/api/tenant/${slug}/guardian/appointments`, { cache: "no-store", credentials: "include" });
    if (response.ok) setData(await response.json());
  }
  useEffect(() => { load(); }, [slug]);

  async function patchAppointment(id: string, body: Record<string, unknown>) {
    await fetch(`/api/tenant/${slug}/guardian/appointments/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify(body) });
    await load();
  }

  const appointments = useMemo(() => (data?.appointments || []).filter((item) => status === "all" || item.status === status), [data?.appointments, status]);
  if (!data) return <div className="flex min-h-64 items-center justify-center rounded-2xl border border-border bg-card text-sm text-muted-foreground">Loading appointments...</div>;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Care Scheduling"
        title="Guardian appointment management"
        subtitle="Review, reschedule, and cancel visits across linked profiles."
      />

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard title="Total" value={data.stats.total} icon={ListChecks} tone="primary" />
        <StatCard title="Upcoming" value={data.stats.upcoming} icon={CalendarDays} tone="info" />
        <StatCard title="Completed" value={data.stats.completed} icon={CheckCircle2} tone="success" />
        <StatCard title="Cancelled" value={data.stats.cancelled} icon={CircleX} tone="destructive" />
      </div>

      <SectionCard title="Filters" description="Narrow the appointment list" contentClassName="p-4">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground md:max-w-xs">
          <option value="all">All statuses</option>
          <option value="scheduled">Scheduled</option>
          <option value="confirmed">Confirmed</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </SectionCard>

      <SectionCard title="Appointments" description={`${appointments.length} visit${appointments.length === 1 ? "" : "s"} in this view`}>
        <div className="space-y-3">
          {appointments.map((item) => (
            <div key={item.id} className="rounded-xl border border-border bg-background p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{item.childName}</p>
                  <p className="text-sm text-muted-foreground">{item.type} with {item.doctorName}</p>
                  <p className="mt-2 text-sm text-muted-foreground">{new Date(`${item.date}T${item.time || "00:00"}`).toLocaleString()}</p>
                  <p className="mt-1 text-sm text-foreground">{item.reason}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill tone={STATUS_TONES[item.status] || "neutral"} withDot className="capitalize">{item.status}</StatusPill>
                  {item.canReschedule ? (
                    <button onClick={() => patchAppointment(item.id, { date: item.date, timeSlot: item.time, status: "scheduled" })} className="rounded-lg border border-border px-3 py-2 text-sm text-foreground transition hover:bg-muted">Reschedule</button>
                  ) : null}
                  {item.canCancel ? (
                    <button onClick={() => patchAppointment(item.id, { status: "cancelled" })} className="rounded-lg border border-destructive/30 px-3 py-2 text-sm text-destructive transition hover:bg-destructive/10">Cancel</button>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
          {appointments.length === 0 ? <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No appointments matched the current filters.</p> : null}
        </div>
      </SectionCard>
    </div>
  );
}
