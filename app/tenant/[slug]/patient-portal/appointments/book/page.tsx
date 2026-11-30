"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTenantPath } from "@/hooks/useTenantPath";
import { CalendarDays, Save } from "lucide-react";
import { PageHeader, SectionCard } from "@/components/ui";

type OptionsData = { doctors: Array<{ id: string; name: string; email: string }>; appointmentTypes: string[] };
type AppointmentData = { appointments: Array<{ id: string; doctorId?: string | null; appointmentType: string; reason: string; notes: string; scheduledAt?: string | null }> };

export default function PatientBookAppointmentPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const router = useRouter();
  const tenantPath = useTenantPath();
  const searchParams = useSearchParams();
  const appointmentId = searchParams.get("appointmentId");
  const [options, setOptions] = useState<OptionsData>({ doctors: [], appointmentTypes: [] });
  const [form, setForm] = useState({ doctorId: "", appointmentType: "Consultation", scheduledAt: "", reason: "", notes: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function load() {
      const [optionsRes, appointmentsRes] = await Promise.all([
        fetch(`/api/tenant/${slug}/patient/appointments/options`, { cache: "no-store", credentials: "include" }),
        fetch(`/api/tenant/${slug}/patient/appointments`, { cache: "no-store", credentials: "include" }),
      ]);
      const optionsData = optionsRes.ok ? await optionsRes.json() : { doctors: [], appointmentTypes: [] };
      setOptions(optionsData);
      if (appointmentId && appointmentsRes.ok) {
        const appointmentsData = (await appointmentsRes.json()) as AppointmentData;
        const existing = appointmentsData.appointments.find((item) => item.id === appointmentId);
        if (existing) {
          setForm({
            doctorId: existing.doctorId || "",
            appointmentType: existing.appointmentType || "Consultation",
            scheduledAt: existing.scheduledAt ? new Date(existing.scheduledAt).toISOString().slice(0, 16) : "",
            reason: existing.reason || "",
            notes: existing.notes || "",
          });
        }
      }
    }
    load();
  }, [appointmentId, slug]);

  async function submit() {
    if (!form.doctorId || !form.scheduledAt) return;
    setSaving(true);
    const response = await fetch(appointmentId ? `/api/tenant/${slug}/patient/appointments/${appointmentId}` : `/api/tenant/${slug}/patient/appointments`, {
      method: appointmentId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(form),
    });
    setSaving(false);
    if (response.ok) {
      router.push(tenantPath("/patient-portal/appointments"));
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Appointment Booking"
        title={appointmentId ? "Reschedule appointment" : "Book a new appointment"}
        subtitle="Choose a doctor, visit type, and schedule. This writes directly to the tenant appointment ledger."
      />

      <div className="grid gap-6 xl:grid-cols-[1.4fr_0.9fr]">
        <SectionCard title="Visit details" description="Complete the scheduling fields below." leadIcon={<CalendarDays className="h-4 w-4" />}>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="space-y-2 text-sm text-foreground">
              <span>Doctor</span>
              <select value={form.doctorId} onChange={(e) => setForm((current) => ({ ...current, doctorId: e.target.value }))} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground">
                <option value="">Select doctor</option>
                {options.doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name}</option>)}
              </select>
            </label>
            <label className="space-y-2 text-sm text-foreground">
              <span>Appointment type</span>
              <select value={form.appointmentType} onChange={(e) => setForm((current) => ({ ...current, appointmentType: e.target.value }))} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground">
                {options.appointmentTypes.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
            </label>
            <label className="space-y-2 text-sm text-foreground md:col-span-2">
              <span>Date and time</span>
              <input type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm((current) => ({ ...current, scheduledAt: e.target.value }))} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground" />
            </label>
            <label className="space-y-2 text-sm text-foreground md:col-span-2">
              <span>Reason</span>
              <input value={form.reason} onChange={(e) => setForm((current) => ({ ...current, reason: e.target.value }))} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground" placeholder="What is this visit for?" />
            </label>
            <label className="space-y-2 text-sm text-foreground md:col-span-2">
              <span>Notes</span>
              <textarea value={form.notes} onChange={(e) => setForm((current) => ({ ...current, notes: e.target.value }))} className="min-h-32 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground" placeholder="Extra context for the clinic" />
            </label>
          </div>
          <div className="mt-6 flex gap-3">
            <button onClick={submit} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : appointmentId ? "Save changes" : "Book appointment"}
            </button>
            <button onClick={() => router.push(tenantPath("/patient-portal/appointments"))} className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted">Back</button>
          </div>
        </SectionCard>

        <SectionCard title="Booking guidance" description="How this form interacts with the clinic schedule" leadIcon={<CalendarDays className="h-4 w-4" />}>
          <ul className="space-y-3 text-sm text-muted-foreground">
            <li>Bookings appear in receptionist and doctor appointment workflows automatically.</li>
            <li>Rescheduling preserves the same appointment record and updates timing, doctor, and notes.</li>
            <li>Use the notes field for prep instructions or questions you want visible at check-in.</li>
          </ul>
        </SectionCard>
      </div>
    </div>
  );
}
