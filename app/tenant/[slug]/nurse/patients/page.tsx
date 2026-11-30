"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, BedDouble, HeartPulse, Mail, Phone, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { Button, Input, PageHeader, SectionCard, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton, StatCard, StatusPill } from "@/components/ui";
import { withTenantPrefix } from "@/lib/tenant-routing";

function patientTone(status?: string | null): "neutral" | "success" | "warning" | "info" | "destructive" {
  const normalized = String(status || "").toLowerCase();
  if (normalized === "critical") return "destructive";
  if (normalized === "declining") return "warning";
  if (normalized === "improving") return "info";
  if (normalized === "active") return "success";
  return "neutral";
}

function toAge(dob?: string | Date | null) {
  if (!dob) return "-";
  const birth = new Date(dob);
  return String(Math.max(0, new Date().getFullYear() - birth.getFullYear()));
}

export default function NursePatientsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const hostname = typeof window !== "undefined" ? window.location.hostname : null;
  const toTenantPath = (path: string) => withTenantPrefix(path, slug, hostname);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["tenant-nurse-patients", slug, search, status],
    queryFn: async () => {
      const qs = new URLSearchParams({ slug, status, search });
      const response = await fetch(`/api/nurse/patients?${qs.toString()}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Failed to load patients");
      return response.json();
    },
  });

  const patients = data?.patients || [];
  const stats = data?.stats;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="NURSING / PATIENT ROSTER"
        title="Assigned Patients"
        subtitle="Live nursing roster with bed placement, allergies, condition flags, and doctor context."
        className="mb-0"
        actions={<Button variant="outline" onClick={() => refetch()} disabled={isFetching}><RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />Refresh</Button>}
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {isLoading ? Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-28 w-full" />) : (
          <>
            <StatCard title="Roster Size" value={stats?.total ?? 0} subtitle="Patients visible to the nursing team." tone="neutral" />
            <StatCard title="Critical Status" value={stats?.critical ?? 0} subtitle="Needs rapid review or escalated monitoring." tone="destructive" />
            <StatCard title="Bed Occupancy" value={stats?.occupiedBeds ?? 0} subtitle="Documented ward and bed assignments." tone="info" />
            <StatCard title="Needs Review" value={stats?.pendingReview ?? 0} subtitle="Cases to revisit this shift." tone="warning" />
          </>
        )}
      </div>

      <SectionCard title="Roster Filters" description="Search by patient, MRN, room, or current status.">
        <div className="flex flex-col gap-4 lg:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search patient, MRN, or room" className="pl-10" />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-full lg:w-48"><SelectValue placeholder="Filter by status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="critical">Critical</SelectItem>
              <SelectItem value="improving">Improving</SelectItem>
              <SelectItem value="declining">Declining</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </SectionCard>

      <div className="grid gap-6 xl:grid-cols-[1.5fr_0.9fr]">
        <SectionCard title="Patient Registry" description="Clinical and bedside context for each admitted patient.">
          {isLoading ? (
            <div className="space-y-4">{Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-44 w-full" />)}</div>
          ) : patients.length ? (
            <div className="space-y-4">
              {patients.map((patient: any) => (
                <div key={patient.id} className="rounded-2xl border border-border bg-background p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-lg font-semibold text-foreground">{patient.fullName || `${patient.firstName || ""} ${patient.lastName || ""}`.trim()}</h3>
                          <StatusPill tone="neutral">MRN {patient.mrn || "Pending"}</StatusPill>
                          <StatusPill tone={patientTone(patient.currentStatus)} withDot className="capitalize">{patient.currentStatus || "active"}</StatusPill>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{toAge(patient.dob)} years | {patient.gender || "Not set"} | {patient.ward || "Ward pending"} / Room {patient.room || "-"} / Bed {patient.bed || "-"}</p>
                      </div>

                      <div className="grid gap-3 text-sm md:grid-cols-2">
                        <div className="rounded-xl border border-border p-3">
                          <p className="font-medium text-foreground">Primary condition</p>
                          <p className="mt-1 text-muted-foreground">{patient.primaryCondition || "Not documented"}</p>
                        </div>
                        <div className="rounded-xl border border-border p-3">
                          <p className="font-medium text-foreground">Attending doctor</p>
                          <p className="mt-1 text-muted-foreground">{patient.doctorName || "Unassigned"}</p>
                        </div>
                      </div>

                      {patient.allergies?.length ? (
                        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 dark:border-rose-500/30 dark:bg-rose-500/10">
                          <div className="flex items-center gap-2 text-sm font-semibold text-rose-700 dark:text-rose-300"><AlertTriangle className="h-4 w-4" />Allergies</div>
                          <p className="mt-2 text-sm text-rose-700 dark:text-rose-300">{patient.allergies.join(", ")}</p>
                        </div>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-2 lg:w-64 lg:justify-end">
                      <Link href={toTenantPath(`/nurse/vitals?patientId=${patient.id}`)} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground"><HeartPulse className="h-4 w-4" />Vitals</Link>
                      <Link href={toTenantPath(`/nurse/care-plans?patientId=${patient.id}`)} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground"><ShieldAlert className="h-4 w-4" />Care Plan</Link>
                      {patient.phone ? <a href={`tel:${patient.phone}`} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground"><Phone className="h-4 w-4" />Call</a> : null}
                      {patient.email ? <a href={`mailto:${patient.email}`} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground"><Mail className="h-4 w-4" />Email</a> : null}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="text-sm text-muted-foreground">No patients matched the current filters.</p>}
        </SectionCard>

        <SectionCard title="Roster Intelligence" description="Fast safety and continuity-of-care view for the current shift.">
          <div className="grid gap-3 sm:grid-cols-2">
            <StatCard title="Bed Coverage" value={stats?.occupiedBeds ?? 0} subtitle="Active bed placement and bedside documentation." icon={BedDouble} tone="info" />
            <StatCard title="Clinical Review" value={stats?.critical ?? 0} subtitle="Flagged for rapid review this shift." icon={AlertTriangle} tone="destructive" />
          </div>
          <SectionCard title="Doctor Coverage" className="mt-6">
            <p className="text-sm text-muted-foreground">Every roster card includes the latest linked doctor from the patient encounter history so handoffs stay traceable.</p>
          </SectionCard>
        </SectionCard>
      </div>
    </div>
  );
}
