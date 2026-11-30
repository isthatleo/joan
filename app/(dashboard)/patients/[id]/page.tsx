"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

type StatusTone = "neutral" | "success" | "warning" | "info" | "destructive" | "primary";

function statusTone(status?: string | null): StatusTone {
  switch (status) {
    case "completed":
      return "success";
    case "scheduled":
      return "info";
    case "cancelled":
      return "destructive";
    default:
      return "neutral";
  }
}

function formatDate(value?: string | Date | null) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString();
}

export default function PatientDetailPage() {
  const params = useParams();
  const id = params.id as string;

  const { data, isError } = useQuery({
    queryKey: ["doctor-patient-detail", id],
    queryFn: async () => {
      const response = await fetch(`/api/doctor/patients/${id}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Failed to load patient");
      return payload;
    },
    enabled: !!id,
  });

  const patient = data?.patient;
  const stats = data?.stats ?? {};
  const recentAppointments = data?.recentAppointments ?? [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="CLINICAL / PATIENT RECORD"
        title="Patient Record"
        subtitle="Review the registered profile and recent appointment activity."
        className="mb-0"
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={`/appointments/book?patientId=${id}`} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
              Book Appointment
            </Link>
            <Link href="/patients" className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground">
              Back to Patients
            </Link>
          </div>
        }
      />

      {isError ? (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Failed to load patient details.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <StatCard title="Appointments" value={stats.appointments ?? 0} tone="info" />
            <StatCard title="Visits" value={stats.visits ?? 0} tone="primary" />
            <StatCard title="Lab Orders" value={stats.labOrders ?? 0} tone="warning" />
            <StatCard title="Prescriptions" value={stats.prescriptions ?? 0} tone="success" />
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
            <SectionCard title="Patient Profile" description="Registered demographic and contact information." className="xl:col-span-2">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Email</p>
                  <p className="mt-1 text-sm text-foreground">{patient?.email || "Not provided"}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Phone</p>
                  <p className="mt-1 text-sm text-foreground tabular-nums">{patient?.phone || "Not provided"}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Date of Birth</p>
                  <p className="mt-1 text-sm text-foreground tabular-nums">{formatDate(patient?.dob)}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Gender</p>
                  <p className="mt-1 text-sm capitalize text-foreground">{patient?.gender || "Not specified"}</p>
                </div>
                <div className="md:col-span-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Address</p>
                  <p className="mt-1 text-sm text-foreground">{patient?.address || "Not provided"}</p>
                </div>
              </div>
            </SectionCard>

            <SectionCard title="Recent Appointments" description="Latest scheduled activity for this record.">
              <div className="space-y-3">
                {recentAppointments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No appointments recorded.</p>
                ) : (
                  recentAppointments.map((appointment: any) => (
                    <div key={appointment.id} className="rounded-lg border border-border px-4 py-3">
                      <p className="text-sm font-medium text-foreground tabular-nums">{formatDate(appointment.scheduledAt)}</p>
                      <StatusPill tone={statusTone(appointment.status)} withDot className="mt-2 capitalize">
                        {appointment.status || "scheduled"}
                      </StatusPill>
                    </div>
                  ))
                )}
              </div>
            </SectionCard>
          </div>
        </>
      )}
    </div>
  );
}
