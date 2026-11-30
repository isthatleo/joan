"use client";

import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { CalendarDays, ClipboardList, Stethoscope } from "lucide-react";
import { PageHeader, SectionCard } from "@/components/ui";

type Options = { children: Array<{ id: string; name: string; canSchedule: boolean }>; doctors: Array<{ id: string; name: string; specialty: string }>; appointmentTypes: Array<{ id: string; name: string; duration: number; description: string }>; slots?: Array<{ id: string; time: string; available: boolean }> };

export default function GuardianBookPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const slug = params?.slug as string;
  const [options, setOptions] = useState<Options | null>(null);
  const [slots, setSlots] = useState<Array<{ id: string; time: string; available: boolean }>>([]);
  const [form, setForm] = useState({ childId: searchParams.get("child") || "", doctorId: "", appointmentTypeId: "consultation", date: "", timeSlot: "", reason: "", notes: "" });

  useEffect(() => { fetch(`/api/tenant/${slug}/guardian/appointments/options`, { cache: "no-store", credentials: "include" }).then((res) => res.json()).then(setOptions); }, [slug]);
  useEffect(() => { if (form.doctorId && form.date) fetch(`/api/tenant/${slug}/guardian/appointments/options?doctorId=${form.doctorId}&date=${form.date}`, { cache: "no-store", credentials: "include" }).then((res) => res.json()).then((data) => setSlots(data.slots || [])); }, [form.date, form.doctorId, slug]);

  async function submit() {
    const response = await fetch(`/api/tenant/${slug}/guardian/appointments`, { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include", body: JSON.stringify(form) });
    if (response.ok) window.location.href = `/tenant/${slug}/guardian/appointments`;
  }

  if (!options) return <div className="flex min-h-64 items-center justify-center rounded-2xl border border-border bg-card text-sm text-muted-foreground">Loading booking options...</div>;

  const inputClass = "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Care Scheduling"
        title="Schedule a child visit"
        subtitle="Select a profile, provider, and visit window from the tenant scheduling options."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Visit details" description="Complete the scheduling fields to confirm a visit." leadIcon={<CalendarDays className="h-4 w-4" />}>
          <div className="space-y-4">
            <label className="block space-y-2 text-sm text-foreground">
              <span>Profile</span>
              <select value={form.childId} onChange={(e) => setForm({ ...form, childId: e.target.value })} className={inputClass}><option value="">Select child</option>{options.children.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
            </label>
            <label className="block space-y-2 text-sm text-foreground">
              <span>Visit type</span>
              <select value={form.appointmentTypeId} onChange={(e) => setForm({ ...form, appointmentTypeId: e.target.value })} className={inputClass}>{options.appointmentTypes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
            </label>
            <label className="block space-y-2 text-sm text-foreground">
              <span>Doctor</span>
              <select value={form.doctorId} onChange={(e) => setForm({ ...form, doctorId: e.target.value })} className={inputClass}><option value="">Select doctor</option>{options.doctors.map((item) => <option key={item.id} value={item.id}>{item.name} - {item.specialty}</option>)}</select>
            </label>
            <label className="block space-y-2 text-sm text-foreground">
              <span>Date</span>
              <input type="date" value={form.date} min={new Date().toISOString().split("T")[0]} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputClass} />
            </label>
            <label className="block space-y-2 text-sm text-foreground">
              <span>Time slot</span>
              <select value={form.timeSlot} onChange={(e) => setForm({ ...form, timeSlot: e.target.value })} className={inputClass}><option value="">Select time slot</option>{slots.filter((item) => item.available).map((item) => <option key={item.id} value={item.time}>{item.time}</option>)}</select>
            </label>
            <label className="block space-y-2 text-sm text-foreground">
              <span>Reason for visit</span>
              <textarea value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} placeholder="Reason for visit" className="min-h-24 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground" />
            </label>
            <label className="block space-y-2 text-sm text-foreground">
              <span>Additional notes</span>
              <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Additional notes" className="min-h-24 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground" />
            </label>
            <button onClick={submit} disabled={!form.childId || !form.doctorId || !form.date || !form.timeSlot || !form.reason} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
              <ClipboardList className="h-4 w-4" />
              Confirm booking
            </button>
          </div>
        </SectionCard>

        <SectionCard title="Available providers" description="Clinicians with scheduling availability" leadIcon={<Stethoscope className="h-4 w-4" />}>
          <div className="space-y-3">
            {options.doctors.map((item) => (
              <div key={item.id} className="rounded-xl border border-border bg-background p-4">
                <p className="font-medium text-foreground">{item.name}</p>
                <p className="text-sm text-muted-foreground">{item.specialty}</p>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
