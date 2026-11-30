"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, Loader2 } from "lucide-react";
import { PageHeader, SectionCard } from "@/components/ui";
import { toast } from "sonner";
import { useTenantPath } from "@/hooks/useTenantPath";
import { PhoneNumberInput } from "@/components/forms/PhoneNumberInput";

export default function PatientRegistrationPage() {
  const router = useRouter();
  const tenantPath = useTenantPath();
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    dob: "",
    gender: "",
    address: "",
    status: "active",
  });

  const createPatientMutation = useMutation({
    mutationFn: async () => {
      const response = await fetch("/api/doctor/patients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Failed to create patient");
      return payload;
    },
    onSuccess: (patient) => {
      toast.success("Patient created");
      router.push(tenantPath(`/doctor/patients/${patient.id}`));
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Failed to create patient");
    },
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    createPatientMutation.mutate();
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="CLINICAL / PATIENT ROSTER"
        title="New Patient"
        subtitle="Register a patient record for appointments, consultations, and follow-up care."
        className="mb-0"
        actions={
          <button
            type="button"
            onClick={() => router.push(tenantPath("/doctor/patients"))}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/40"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Patients
          </button>
        }
      />

      <form onSubmit={handleSubmit}>
        <SectionCard title="Patient Details" description="Enter the core demographics and contact information for the new record.">
        <div className="grid gap-4 md:grid-cols-2">
          <label className="space-y-2 text-sm">
            <span className="font-medium text-foreground">First Name</span>
            <input
              required
              value={form.firstName}
              onChange={(event) => setForm((current) => ({ ...current, firstName: event.target.value }))}
              className="h-10 w-full rounded-lg border border-border bg-background px-3 text-foreground"
            />
          </label>
          <label className="space-y-2 text-sm">
            <span className="font-medium text-foreground">Last Name</span>
            <input
              required
              value={form.lastName}
              onChange={(event) => setForm((current) => ({ ...current, lastName: event.target.value }))}
              className="h-10 w-full rounded-lg border border-border bg-background px-3 text-foreground"
            />
          </label>
          <label className="space-y-2 text-sm">
            <span className="font-medium text-foreground">Email</span>
            <input
              type="email"
              value={form.email}
              onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
              className="h-10 w-full rounded-lg border border-border bg-background px-3 text-foreground"
            />
          </label>
          <label className="space-y-2 text-sm">
            <span className="font-medium text-foreground">Phone</span>
            <PhoneNumberInput
              value={form.phone}
              onChange={(value) => setForm((current) => ({ ...current, phone: value }))}
              className="h-10"
            />
          </label>
          <label className="space-y-2 text-sm">
            <span className="font-medium text-foreground">Date of Birth</span>
            <input
              type="date"
              value={form.dob}
              onChange={(event) => setForm((current) => ({ ...current, dob: event.target.value }))}
              className="h-10 w-full rounded-lg border border-border bg-background px-3 text-foreground"
            />
          </label>
          <label className="space-y-2 text-sm">
            <span className="font-medium text-foreground">Gender</span>
            <select
              value={form.gender}
              onChange={(event) => setForm((current) => ({ ...current, gender: event.target.value }))}
              className="h-10 w-full rounded-lg border border-border bg-background px-3 text-foreground"
            >
              <option value="">Select</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="space-y-2 text-sm md:col-span-2">
            <span className="font-medium text-foreground">Address</span>
            <textarea
              value={form.address}
              onChange={(event) => setForm((current) => ({ ...current, address: event.target.value }))}
              className="min-h-24 w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
            />
          </label>
          </div>

          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button
              type="submit"
              disabled={createPatientMutation.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
            >
              {createPatientMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Patient
            </button>
          </div>
        </SectionCard>
      </form>
    </div>
  );
}
