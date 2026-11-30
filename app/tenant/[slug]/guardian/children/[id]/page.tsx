"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CalendarDays, FileText, FlaskConical, Phone, Save, Shield, Syringe, Trash2 } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";
import { DashboardDefinitionList } from "@/components/zyraos-dashboard";

type ChildDetail = {
  child: {
    id: string;
    fullName: string;
    age: number;
    gender: string;
    email: string;
    phone: string;
    address: string;
    allergies: string[];
    conditions: string[];
    healthStatus: string;
    outstandingAmount: number;
  };
  permissions: {
    canViewRecords: boolean;
    canSchedule: boolean;
    emergencyContact: boolean;
  };
  latestVisit?: { reason?: string | null; notes?: string | null; createdAt?: string | null } | null;
  latestVitals?: { temperature?: string | null; bloodPressure?: string | null; heartRate?: string | null; recordedAt?: string | null } | null;
  upcomingAppointments: Array<{ id: string; scheduledAt?: string | null; status: string }>;
  prescriptions: Array<{ id: string; medication?: string | null; dosage?: string | null; status?: string | null }>;
  labOrders: Array<{ id: string; testName?: string | null; status?: string | null }>;
};

export default function GuardianChildDetailPage() {
  const params = useParams();
  const router = useRouter();
  const slug = params?.slug as string;
  const id = params?.id as string;
  const [data, setData] = useState<ChildDetail | null>(null);
  const [permissions, setPermissions] = useState({ canViewRecords: true, canSchedule: true, emergencyContact: false });
  const [saving, setSaving] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadProfile() {
    const response = await fetch(`/api/tenant/${slug}/guardian/children/${id}`, { cache: "no-store", credentials: "include" });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new Error(payload?.error || "Failed to load child profile");
    setData(payload);
    setPermissions(payload.permissions);
  }

  useEffect(() => {
    loadProfile().catch((loadError) => setError(loadError instanceof Error ? loadError.message : "Failed to load child profile"));
  }, [id, slug]);

  async function savePermissions() {
    setSaving(true);
    try {
      const response = await fetch(`/api/tenant/${slug}/guardian/children/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(permissions),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Failed to update permissions");
      setMessage("Child permissions updated");
      setError(null);
      await loadProfile();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Failed to update permissions");
    } finally {
      setSaving(false);
    }
  }

  async function unlinkChild() {
    if (!window.confirm("Unlink this child profile from the guardian dashboard?")) return;
    setUnlinking(true);
    try {
      const response = await fetch(`/api/tenant/${slug}/guardian/children/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "Failed to unlink child");
      router.push(`/tenant/${slug}/guardian/children`);
      router.refresh();
    } catch (unlinkError) {
      setError(unlinkError instanceof Error ? unlinkError.message : "Failed to unlink child");
    } finally {
      setUnlinking(false);
    }
  }

  if (!data && !error) return <div className="flex min-h-64 items-center justify-center rounded-2xl border border-border bg-card text-sm text-muted-foreground">Loading child profile...</div>;
  if (!data) return <div className="flex min-h-64 items-center justify-center rounded-2xl border border-destructive/30 bg-destructive-soft text-sm text-destructive-soft-foreground">{error || "Failed to load child profile"}</div>;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Child Profiles"
        title="Linked profile"
        subtitle="Review care context and manage access for this profile."
        actions={
          <Link href={`/tenant/${slug}/guardian/children`} className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted">Back to profiles</Link>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Outstanding" value={`${data.child.outstandingAmount.toFixed(2)}`} icon={FileText} tone="warning" />
        <StatCard title="Allergies" value={data.child.allergies.length} icon={Shield} tone="info" />
        <StatCard title="Prescriptions" value={data.prescriptions.length} icon={FileText} tone="success" />
        <StatCard title="Lab orders" value={data.labOrders.length} icon={FlaskConical} tone="primary" />
      </div>

      <SectionCard title="Profile overview" description="Care context and linked record activity" leadIcon={<Shield className="h-4 w-4" />}>
        <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-lg font-semibold text-foreground">{data.child.fullName}</p>
              <StatusPill tone="info" withDot className="capitalize">{data.child.healthStatus}</StatusPill>
            </div>
            <div className="mt-4">
              <DashboardDefinitionList items={[
                { label: "Age", value: data.child.age },
                { label: "Gender", value: data.child.gender },
                { label: "Allergies", value: data.child.allergies.length ? data.child.allergies.join(", ") : "None recorded" },
                { label: "Conditions", value: data.child.conditions.length ? data.child.conditions.join(", ") : "None recorded" },
              ]} />
            </div>
          </div>
          <div className="space-y-3">
            <Link href={`/tenant/${slug}/guardian/book?child=${id}`} className="flex items-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90"><CalendarDays className="h-4 w-4" />Book Appointment</Link>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Link href={`/tenant/${slug}/guardian/records?childId=${id}`} className="inline-flex items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-center text-sm font-medium text-foreground transition hover:bg-muted"><FileText className="h-4 w-4" />Records</Link>
              <Link href={`/tenant/${slug}/guardian/lab-results?childId=${id}`} className="inline-flex items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-center text-sm font-medium text-foreground transition hover:bg-muted"><FlaskConical className="h-4 w-4" />Results</Link>
              <Link href={`/tenant/${slug}/guardian/vaccinations?childId=${id}`} className="inline-flex items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-center text-sm font-medium text-foreground transition hover:bg-muted"><Syringe className="h-4 w-4" />Vaccinations</Link>
            </div>
          </div>
        </div>
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="flex flex-col gap-6">
          <div className="grid gap-6 md:grid-cols-2">
            <SectionCard title="Latest visit" description="Most recent recorded encounter">
              <p className="text-sm text-foreground">{data.latestVisit?.reason || "No recorded visit"}</p>
              <p className="mt-2 text-sm text-muted-foreground">{data.latestVisit?.notes || "No notes"}</p>
              {data.latestVisit?.createdAt ? <p className="mt-2 text-xs text-muted-foreground">{new Date(data.latestVisit.createdAt).toLocaleString()}</p> : null}
            </SectionCard>
            <SectionCard title="Latest vitals" description="Most recent recorded measurements">
              <DashboardDefinitionList items={[
                { label: "Temperature", value: data.latestVitals?.temperature || "-" },
                { label: "Blood pressure", value: data.latestVitals?.bloodPressure || "-" },
                { label: "Heart rate", value: data.latestVitals?.heartRate || "-" },
                { label: "Recorded", value: data.latestVitals?.recordedAt ? new Date(data.latestVitals.recordedAt).toLocaleString() : "-" },
              ]} />
            </SectionCard>
          </div>

          <div className="grid gap-6 md:grid-cols-3">
            <SectionCard title="Upcoming appointments" description="Scheduled visits">
              <div className="space-y-3">
                {data.upcomingAppointments.length ? data.upcomingAppointments.map((item) => (
                  <Link key={item.id} href={`/tenant/${slug}/guardian/appointments`} className="block rounded-lg border border-border bg-background p-3 text-sm text-foreground transition hover:bg-muted/60">
                    <span>{item.scheduledAt ? new Date(item.scheduledAt).toLocaleString() : "Pending"}</span>
                    <span className="mt-1 block"><StatusPill tone="info" className="capitalize">{item.status}</StatusPill></span>
                  </Link>
                )) : <p className="text-sm text-muted-foreground">No upcoming appointments.</p>}
              </div>
            </SectionCard>
            <SectionCard title="Prescriptions" description="Current and recent medication orders">
              <div className="space-y-3">
                {data.prescriptions.length ? data.prescriptions.map((item) => (
                  <Link key={item.id} href={`/tenant/${slug}/guardian/records?childId=${id}`} className="block rounded-lg border border-border bg-background p-3 text-sm text-foreground transition hover:bg-muted/60">
                    <span>{item.medication || "Medication"}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">{item.dosage || "Dosage not recorded"}</span>
                  </Link>
                )) : <p className="text-sm text-muted-foreground">No prescriptions.</p>}
              </div>
            </SectionCard>
            <SectionCard title="Lab orders" description="Requested diagnostic tests">
              <div className="space-y-3">
                {data.labOrders.length ? data.labOrders.map((item) => (
                  <Link key={item.id} href={`/tenant/${slug}/guardian/lab-results`} className="block rounded-lg border border-border bg-background p-3 text-sm text-foreground transition hover:bg-muted/60">
                    <span>{item.testName || "Lab order"}</span>
                    <span className="mt-1 block"><StatusPill tone="info" className="capitalize">{item.status || "pending"}</StatusPill></span>
                  </Link>
                )) : <p className="text-sm text-muted-foreground">No lab orders.</p>}
              </div>
            </SectionCard>
          </div>
        </div>

        <div className="flex flex-col gap-6">
          <SectionCard title="Guardian permissions" description="Control access for this profile" leadIcon={<Shield className="h-4 w-4" />}>
            <div className="space-y-4">
              <label className="flex items-start gap-3 rounded-xl border border-border bg-background p-4">
                <input type="checkbox" checked={permissions.canViewRecords} onChange={(event) => setPermissions((current) => ({ ...current, canViewRecords: event.target.checked }))} className="mt-1" />
                <div><p className="font-medium text-foreground">View records</p><p className="text-sm text-muted-foreground">Access clinical history, results, and prescriptions.</p></div>
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-border bg-background p-4">
                <input type="checkbox" checked={permissions.canSchedule} onChange={(event) => setPermissions((current) => ({ ...current, canSchedule: event.target.checked }))} className="mt-1" />
                <div><p className="font-medium text-foreground">Manage appointments</p><p className="text-sm text-muted-foreground">Book and reschedule visits for this child.</p></div>
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-border bg-background p-4">
                <input type="checkbox" checked={permissions.emergencyContact} onChange={(event) => setPermissions((current) => ({ ...current, emergencyContact: event.target.checked }))} className="mt-1" />
                <div><p className="font-medium text-foreground">Emergency contact</p><p className="text-sm text-muted-foreground">Use this guardian as emergency contact for this child.</p></div>
              </label>
            </div>
            {message ? <p className="mt-4 text-sm text-success-soft-foreground">{message}</p> : null}
            {error ? <p className="mt-4 text-sm text-destructive">{error}</p> : null}
            <button onClick={savePermissions} disabled={saving} className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
              <Save className="h-4 w-4" />
              {saving ? "Saving..." : "Save permissions"}
            </button>
          </SectionCard>

          <SectionCard title="Contact details" description="Profile contact channels" leadIcon={<Phone className="h-4 w-4" />}>
            <DashboardDefinitionList items={[
              { label: "Email", value: data.child.email || "-" },
              { label: "Phone", value: data.child.phone || "-" },
              { label: "Address", value: data.child.address || "-" },
            ]} />
            <div className="mt-4 flex gap-2">
              {data.child.phone ? <a href={`tel:${data.child.phone}`} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-border px-3 py-2 text-center text-sm font-medium text-foreground transition hover:bg-muted"><Phone className="h-4 w-4" />Call</a> : null}
              {data.child.email ? <a href={`mailto:${data.child.email}`} className="flex-1 rounded-lg border border-border px-3 py-2 text-center text-sm font-medium text-foreground transition hover:bg-muted">Email</a> : null}
            </div>
            <button onClick={unlinkChild} disabled={unlinking} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-destructive/40 px-4 py-2 text-sm font-medium text-destructive transition hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-50">
              <Trash2 className="h-4 w-4" />
              {unlinking ? "Removing..." : "Remove child from guardian profile"}
            </button>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
