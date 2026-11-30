"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, CheckCircle, Clock, Plus, Search, XCircle } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";
import { toast } from "sonner";

type StatusTone = "neutral" | "success" | "warning" | "info" | "destructive" | "primary";

function statusTone(status?: string | null): StatusTone {
  switch (status) {
    case "scheduled":
      return "info";
    case "completed":
      return "success";
    case "cancelled":
      return "destructive";
    default:
      return "neutral";
  }
}

function formatDateTime(value?: string | Date | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function AppointmentsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [range, setRange] = useState("upcoming");

  const { data, isLoading, isError } = useQuery({
    queryKey: ["doctor-appointments", search, status, range],
    queryFn: async () => {
      const params = new URLSearchParams({ status, range });
      if (search) params.set("search", search);
      const response = await fetch(`/api/doctor/appointments?${params.toString()}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Failed to load appointments");
      return payload;
    },
  });

  const appointments = data ?? [];

  const metrics = useMemo(() => ({
    total: appointments.length,
    scheduled: appointments.filter((item: any) => item.status === "scheduled").length,
    completed: appointments.filter((item: any) => item.status === "completed").length,
    cancelled: appointments.filter((item: any) => item.status === "cancelled").length,
  }), [appointments]);

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, nextStatus }: { id: string; nextStatus: string }) => {
      const response = await fetch("/api/doctor/appointments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: nextStatus }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Failed to update appointment");
      return payload;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctor-appointments"] });
      toast.success("Appointment updated");
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Failed to update appointment");
    },
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="WORKSPACE / SCHEDULING"
        title="Appointments"
        subtitle="Review and schedule your real appointment calendar."
        className="mb-0"
        actions={
          <Link
            href="/appointments/book"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            <Plus className="h-4 w-4" />
            New Appointment
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Loaded Appointments" value={metrics.total} tone="info" icon={CalendarDays} />
        <StatCard title="Scheduled" value={metrics.scheduled} tone="primary" icon={Clock} />
        <StatCard title="Completed" value={metrics.completed} tone="success" icon={CheckCircle} />
        <StatCard title="Cancelled" value={metrics.cancelled} tone="destructive" icon={XCircle} />
      </div>

      <SectionCard title="Filters" description="Narrow the appointment list by patient, status, and date range.">
        <div className="grid gap-3 md:grid-cols-[1fr_180px_180px]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search by patient name or email"
              className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-3 text-sm text-foreground"
            />
          </div>
          <select value={status} onChange={(event) => setStatus(event.target.value)} className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground">
            <option value="all">All statuses</option>
            <option value="scheduled">Scheduled</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select value={range} onChange={(event) => setRange(event.target.value)} className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground">
            <option value="upcoming">Upcoming</option>
            <option value="today">Today</option>
            <option value="week">This week</option>
            <option value="month">This month</option>
            <option value="all">All dates</option>
          </select>
        </div>
      </SectionCard>

      {isError && (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Failed to load appointments.
        </div>
      )}

      <SectionCard
        title="Appointment List"
        description={`${appointments.length} appointment(s) loaded`}
        flush
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40">
              <tr>
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Patient</th>
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Scheduled</th>
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Status</th>
                <th className="px-5 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                Array.from({ length: 6 }).map((_, index) => (
                  <tr key={index} className="border-t border-border">
                    <td colSpan={4} className="px-5 py-4 text-muted-foreground">Loading appointments...</td>
                  </tr>
                ))
              ) : appointments.length === 0 ? (
                <tr className="border-t border-border">
                  <td colSpan={4} className="px-5 py-8 text-center text-muted-foreground">
                    No appointments match the current filters.
                  </td>
                </tr>
              ) : (
                appointments.map((appointment: any) => (
                  <tr key={appointment.id} className="border-t border-border">
                    <td className="px-5 py-4">
                      <div>
                        <p className="font-medium text-foreground">{appointment.patientName || "Unknown patient"}</p>
                        <p className="text-xs text-muted-foreground">{appointment.patientEmail || appointment.patientPhone || "No contact details"}</p>
                      </div>
                    </td>
                    <td className="px-5 py-4 text-foreground tabular-nums">{formatDateTime(appointment.scheduledAt)}</td>
                    <td className="px-5 py-4">
                      <StatusPill tone={statusTone(appointment.status)} withDot className="capitalize">
                        {appointment.status || "scheduled"}
                      </StatusPill>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-2">
                        <Link href={`/patients/${appointment.patientId}`} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted/40">
                          View Patient
                        </Link>
                        {appointment.status !== "completed" && (
                          <button
                            onClick={() => updateStatusMutation.mutate({ id: appointment.id, nextStatus: "completed" })}
                            className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted/40"
                          >
                            Complete
                          </button>
                        )}
                        {appointment.status !== "cancelled" && (
                          <button
                            onClick={() => updateStatusMutation.mutate({ id: appointment.id, nextStatus: "cancelled" })}
                            className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted/40"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
