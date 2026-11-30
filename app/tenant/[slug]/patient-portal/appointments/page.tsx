"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useTenantPath } from "@/hooks/useTenantPath";
import { CalendarDays, CheckCircle2, Eye, RefreshCw, Search, XCircle } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

type AppointmentData = {
  appointments: Array<{ id: string; scheduledAt?: string | null; status: string; doctorId?: string | null; doctorName: string; appointmentType: string; reason: string; notes: string }>;
  summary: { upcoming: number; completed: number; cancelled: number };
};

const STATUS_TONES: Record<string, "success" | "warning" | "info" | "destructive" | "neutral"> = {
  scheduled: "info",
  confirmed: "success",
  completed: "success",
  cancelled: "destructive",
};

export default function PatientAppointmentsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const tenantPath = useTenantPath();
  const [data, setData] = useState<AppointmentData | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function loadData(showSpinner = true) {
    if (showSpinner) setRefreshing(true);
    try {
      const response = await fetch(`/api/tenant/${slug}/patient/appointments`, { cache: "no-store", credentials: "include" });
      if (!response.ok) throw new Error("Failed to load appointments");
      setData(await response.json());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => { loadData(); }, [slug]);

  async function cancelAppointment(id: string) {
    await fetch(`/api/tenant/${slug}/patient/appointments/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status: "cancelled" }),
    });
    await loadData(false);
  }

  const appointments = useMemo(() => (data?.appointments || []).filter((item) => {
    const term = search.toLowerCase();
    return !term || [item.doctorName, item.appointmentType, item.reason].join(" ").toLowerCase().includes(term);
  }), [data?.appointments, search]);

  if (loading || !data) return <div className="flex min-h-64 items-center justify-center rounded-2xl border border-border bg-card text-sm text-muted-foreground">Loading appointments...</div>;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Care Scheduling"
        title="Manage scheduled visits"
        subtitle="Book, review, reschedule, or cancel visits without losing visit context."
        actions={
          <>
            <Link href={tenantPath("/patient-portal/appointments/book")} className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted">Book appointment</Link>
            <button onClick={() => loadData()} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90">
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard title="Upcoming" value={data.summary.upcoming} icon={CalendarDays} tone="info" />
        <StatCard title="Completed" value={data.summary.completed} icon={CheckCircle2} tone="success" />
        <StatCard title="Cancelled" value={data.summary.cancelled} icon={XCircle} tone="destructive" />
      </div>

      <SectionCard title="Find a visit" description="Search by provider, visit type, or reason" contentClassName="p-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search appointments" className="w-full rounded-xl border border-border bg-background py-2 pl-10 pr-3 text-sm text-foreground" />
        </div>
      </SectionCard>

      <SectionCard title="Scheduled visits" description={`${appointments.length} visit${appointments.length === 1 ? "" : "s"} in this view`}>
        <div className="space-y-3">
          {appointments.map((appointment) => (
            <div key={appointment.id} className="rounded-xl border border-border bg-background p-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-2">
                  <p className="text-lg font-semibold text-foreground">{appointment.appointmentType}</p>
                  <p className="text-sm text-muted-foreground">With {appointment.doctorName}</p>
                  <p className="text-sm text-muted-foreground">{appointment.scheduledAt ? new Date(appointment.scheduledAt).toLocaleString() : "Not scheduled"}</p>
                  <p className="text-sm text-foreground">{appointment.reason || "No reason provided"}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill tone={STATUS_TONES[appointment.status] || "neutral"} withDot className="capitalize">{appointment.status}</StatusPill>
                  <Link href={`${tenantPath("/patient-portal/appointments/book")}?appointmentId=${appointment.id}`} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-foreground transition hover:bg-muted"><Eye className="h-4 w-4" />Reschedule</Link>
                  {appointment.status !== "cancelled" && appointment.status !== "completed" ? (
                    <button onClick={() => cancelAppointment(appointment.id)} className="inline-flex items-center gap-2 rounded-lg border border-destructive/30 px-3 py-2 text-xs font-medium text-destructive transition hover:bg-destructive/10"><XCircle className="h-4 w-4" />Cancel</button>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
          {appointments.length === 0 ? <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No appointments found.</p> : null}
        </div>
      </SectionCard>
    </div>
  );
}
