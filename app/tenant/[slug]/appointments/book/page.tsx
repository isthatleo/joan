"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Loader2, RefreshCw, Save, Search, UserRound } from "lucide-react";
import { useTenantPath } from "@/hooks/useTenantPath";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { DashboardDefinitionList } from "@/components/zyraos-dashboard";

type BookingProvider = {
  id: string;
  name: string;
  specialty: string;
  email?: string | null;
  phone?: string | null;
};

type AppointmentType = {
  id: string;
  name: string;
  duration: number;
  description: string;
};

type PatientResult = {
  id: string;
  fullName: string;
  medicalRecordNumber: string;
  phone: string;
  email: string;
};

type ExistingAppointment = {
  id: string;
  patientId: string;
  patientName: string;
  doctorId?: string | null;
  doctorName: string;
  scheduledAt: string | null;
  status: string;
  type: string;
  reason?: string | null;
  notes?: string | null;
};

export default function ReceptionBookAppointmentPage() {
  const { slug } = useParams();
  const tenantSlug = String(slug || "");
  const router = useRouter();
  const searchParams = useSearchParams();
  const tenantPath = useTenantPath();
  const appointmentId = searchParams.get("appointmentId");
  const patientIdFromQuery = searchParams.get("patientId");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [patientSearch, setPatientSearch] = useState("");
  const [patientResults, setPatientResults] = useState<PatientResult[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<PatientResult | null>(null);
  const [providers, setProviders] = useState<BookingProvider[]>([]);
  const [appointmentTypes, setAppointmentTypes] = useState<AppointmentType[]>([]);
  const [existingAppointment, setExistingAppointment] = useState<ExistingAppointment | null>(null);
  const [form, setForm] = useState({
    appointmentType: "consultation",
    doctorId: "",
    date: "",
    time: "",
    reason: "",
    notes: "",
  });

  const isReschedule = Boolean(appointmentId);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const optionsRes = await fetch(`/api/tenant/${tenantSlug}/receptionist/appointments/options`, { cache: "no-store" });
        const optionsPayload = await optionsRes.json().catch(() => null);
        if (optionsRes.ok && optionsPayload) {
          setProviders(Array.isArray(optionsPayload.providers) ? optionsPayload.providers : []);
          setAppointmentTypes(Array.isArray(optionsPayload.appointmentTypes) ? optionsPayload.appointmentTypes : []);
        }

        if (appointmentId) {
          const appointmentsRes = await fetch(`/api/tenant/${tenantSlug}/receptionist/appointments`, { cache: "no-store" });
          const appointmentsPayload = await appointmentsRes.json().catch(() => []);
          const match = Array.isArray(appointmentsPayload)
            ? appointmentsPayload.find((item: ExistingAppointment) => item.id === appointmentId)
            : null;

          if (match) {
            setExistingAppointment(match);
            setSelectedPatient({
              id: match.patientId,
              fullName: match.patientName,
              medicalRecordNumber: "",
              phone: "",
              email: "",
            });
            const when = match.scheduledAt ? new Date(match.scheduledAt) : null;
            setForm({
              appointmentType: match.type || "consultation",
              doctorId: match.doctorId || "",
              date: when ? when.toISOString().slice(0, 10) : "",
              time: when ? when.toTimeString().slice(0, 5) : "",
              reason: match.reason || "",
              notes: match.notes || "",
            });
          }
        } else if (patientIdFromQuery) {
          const profileRes = await fetch(`/api/tenant/${tenantSlug}/receptionist/appointments/patient/${patientIdFromQuery}`, { cache: "no-store" });
          const profilePayload = await profileRes.json().catch(() => null);
          if (profileRes.ok && profilePayload?.patient) {
            setSelectedPatient({
              id: profilePayload.patient.id,
              fullName: profilePayload.patient.fullName,
              medicalRecordNumber: profilePayload.patient.globalPatientId || profilePayload.patient.medicalRecordNumber || "",
              phone: profilePayload.patient.phone || "",
              email: profilePayload.patient.email || "",
            });
          }
        }
      } finally {
        setLoading(false);
      }
    };

    if (tenantSlug) {
      void load();
    }
  }, [tenantSlug, appointmentId, patientIdFromQuery]);

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (!patientSearch.trim() || patientSearch.trim().length < 2 || isReschedule) {
        setPatientResults([]);
        return;
      }
      const response = await fetch(`/api/tenant/${tenantSlug}/receptionist/patients/search?q=${encodeURIComponent(patientSearch.trim())}`, { cache: "no-store" });
      const payload = await response.json().catch(() => []);
      setPatientResults(Array.isArray(payload) ? payload : []);
    }, 250);

    return () => clearTimeout(timer);
  }, [patientSearch, tenantSlug, isReschedule]);

  const selectedProvider = useMemo(
    () => providers.find((provider) => provider.id === form.doctorId) || null,
    [providers, form.doctorId],
  );

  const submit = async () => {
    if (!selectedPatient || !form.date || !form.time) {
      window.alert("Patient, date, and time are required.");
      return;
    }

    try {
      setSaving(true);
      const scheduledAt = new Date(`${form.date}T${form.time}:00`);
      const payload = {
        patientId: selectedPatient.id,
        doctorId: form.doctorId || null,
        scheduledAt: scheduledAt.toISOString(),
        appointmentType: form.appointmentType,
        reason: form.reason,
        notes: form.notes,
        status: "scheduled",
      };

      const response = await fetch(
        isReschedule
          ? `/api/tenant/${tenantSlug}/receptionist/appointments/${appointmentId}`
          : `/api/tenant/${tenantSlug}/receptionist/appointments`,
        {
          method: isReschedule ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );

      const result = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(result?.error || "Failed to save appointment");
      }

      router.push(tenantPath("/appointments"));
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Failed to save appointment");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Front Desk Scheduling"
        title={isReschedule ? "Reschedule Appointment" : "Schedule Appointment"}
        subtitle="Create or update a patient booking using the tenant receptionist workflow."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href={tenantPath("/appointments")}>Back to Appointments</Link>
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
              <RefreshCw className="h-4 w-4" />
              Reload
            </Button>
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-6">
          {!isReschedule ? (
            <SectionCard title="Patient selection" description="Search for the patient before scheduling the appointment.">
              <div className="space-y-4">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={patientSearch}
                    onChange={(event) => setPatientSearch(event.target.value)}
                    placeholder="Search by patient name, MRN, or registered phone"
                    className="h-11 pl-10"
                  />
                </div>
                <div className="space-y-2">
                  {selectedPatient ? (
                    <div className="min-w-0 rounded-xl border border-primary/30 bg-primary/10 p-4">
                      <p className="break-words font-medium text-foreground">{selectedPatient.fullName}</p>
                      <p className="mt-1 break-words text-xs text-muted-foreground">{selectedPatient.medicalRecordNumber || selectedPatient.phone || selectedPatient.email || "No contact details"}</p>
                    </div>
                  ) : null}
                  {patientResults.map((patient) => (
                    <button
                      key={patient.id}
                      onClick={() => { setSelectedPatient(patient); setPatientResults([]); setPatientSearch(patient.fullName); }}
                      className="w-full min-w-0 rounded-xl border border-border bg-background/70 p-4 text-left transition-colors hover:bg-muted/40"
                    >
                      <p className="break-words font-medium text-foreground">{patient.fullName}</p>
                      <p className="mt-1 break-words text-xs text-muted-foreground">{patient.medicalRecordNumber || patient.phone || patient.email || "No contact details"}</p>
                    </button>
                  ))}
                </div>
              </div>
            </SectionCard>
          ) : (
            <SectionCard title="Existing booking" description="The visit being rescheduled is already linked to this patient.">
              <p className="min-w-0 break-words font-medium text-foreground">{selectedPatient?.fullName || existingAppointment?.patientName}</p>
            </SectionCard>
          )}

          <SectionCard title="Appointment details" description="Choose the type, clinician, and schedule for this visit.">
            <div className="space-y-5">
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="min-w-0 space-y-2">
                  <label htmlFor="appointment-type" className="block text-sm font-medium text-foreground">Appointment Type</label>
                  <select
                    id="appointment-type"
                    value={form.appointmentType}
                    onChange={(event) => setForm((current) => ({ ...current, appointmentType: event.target.value }))}
                    className="h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                  >
                    {appointmentTypes.map((type) => (
                      <option key={type.id} value={type.name}>{type.name}</option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0 space-y-2">
                  <label htmlFor="appointment-doctor" className="block text-sm font-medium text-foreground">Doctor</label>
                  <select
                    id="appointment-doctor"
                    value={form.doctorId}
                    onChange={(event) => setForm((current) => ({ ...current, doctorId: event.target.value }))}
                    className="h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                  >
                    <option value="">Unassigned / front desk hold</option>
                    {providers.map((provider) => (
                      <option key={provider.id} value={provider.id}>{provider.name}</option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0 space-y-2">
                  <label htmlFor="appointment-date" className="block text-sm font-medium text-foreground">Date</label>
                  <Input id="appointment-date" type="date" value={form.date} onChange={(event) => setForm((current) => ({ ...current, date: event.target.value }))} className="h-11" />
                </div>
                <div className="min-w-0 space-y-2">
                  <label htmlFor="appointment-time" className="block text-sm font-medium text-foreground">Time</label>
                  <Input id="appointment-time" type="time" value={form.time} onChange={(event) => setForm((current) => ({ ...current, time: event.target.value }))} className="h-11" />
                </div>
                <div className="min-w-0 space-y-2 lg:col-span-2">
                  <label htmlFor="appointment-reason" className="block text-sm font-medium text-foreground">Reason</label>
                  <Input id="appointment-reason" value={form.reason} onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))} placeholder="Reason for this appointment" className="h-11" />
                </div>
                <div className="min-w-0 space-y-2 lg:col-span-2">
                  <label htmlFor="appointment-notes" className="block text-sm font-medium text-foreground">Notes</label>
                  <Textarea id="appointment-notes" value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} placeholder="Optional front desk notes" className="min-h-28" />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button onClick={submit} disabled={saving}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  {isReschedule ? "Save Reschedule" : "Schedule Appointment"}
                </Button>
                {selectedPatient ? (
                  <Button asChild variant="outline">
                    <Link href={tenantPath(`/patients/${selectedPatient.id}`)}>
                      <UserRound className="h-4 w-4" />
                      Open Patient
                    </Link>
                  </Button>
                ) : null}
              </div>
            </div>
          </SectionCard>
        </div>

        <aside className="space-y-4">
          <SectionCard title="Booking Summary" description="Current selections for this visit.">
            <DashboardDefinitionList
              items={[
                { label: "Patient", value: selectedPatient?.fullName || "Select patient" },
                { label: "Doctor", value: selectedProvider?.name || "Unassigned" },
                { label: "Schedule", value: form.date && form.time ? `${form.date} at ${form.time}` : "Pick a date and time", mono: true },
                { label: "Type", value: form.appointmentType || "Select type" },
              ]}
            />
          </SectionCard>

          <SectionCard title="Workflow Notes" description="Receptionist handoff reminders.">
            <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
              <li>Use this page for both new bookings and reschedules from the receptionist worklist.</li>
              <li>If a doctor is not chosen yet, save the booking as unassigned and route it later.</li>
              <li>Reason and notes are preserved for front-desk review and downstream handoff.</li>
            </ul>
          </SectionCard>

          {isReschedule && existingAppointment ? (
            <SectionCard className="border-amber-500/30 bg-amber-500/10">
              <div className="flex min-w-0 items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <div className="min-w-0 text-sm text-foreground">
                  <p className="font-medium">Rescheduling existing booking</p>
                  <p className="mt-1 text-muted-foreground">Current status: {existingAppointment.status}</p>
                </div>
              </div>
            </SectionCard>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
