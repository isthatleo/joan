"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Activity, Calendar, Eye, Loader2, Mail, Phone, RefreshCw, Search, UserCheck, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { withTenantPrefix } from "@/lib/tenant-routing";
import { useAuthStore } from "@/stores/auth"; // Import useAuthStore
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatCard } from "@/components/StatCard";
import { DashboardStatusBadge } from "@/components/zyraos-dashboard";

type Patient = {
  id: string;
  userId: string;
  patientRecordId: string | null;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string;
  dob: string | null;
  gender: string;
  address: string;
  status: "active" | "inactive";
  isActive: boolean;
  appointmentCount: number;
  visitCount: number;
  lastVisitAt: string | null;
  medicalRecordNumber?: string | null;
  role?: string;
  roles?: string[];
  createdAt: string;
};

type PatientStats = {
  total: number;
  active: number;
  inactive: number;
  newThisMonth: number;
  withPatientRecord: number;
};

const EMPTY_STATS: PatientStats = {
  total: 0,
  active: 0,
  inactive: 0,
  newThisMonth: 0,
  withPatientRecord: 0,
};

function formatDate(value?: string | null) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return date.toLocaleDateString();
}

function isPatientRole(patient: Patient) {
  const roles = [patient.role, ...(patient.roles || [])].map((role) => String(role || "").trim().toLowerCase());
  return roles.includes("patient");
}

export default function PatientsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const hostname = typeof window !== "undefined" ? window.location.hostname : null;
  const { user } = useAuthStore(); // Get user from auth store
  const [patients, setPatients] = useState<Patient[]>([]);
  const [stats, setStats] = useState<PatientStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [error, setError] = useState<string | null>(null);

  const toTenantPath = (path: string) => withTenantPrefix(path, slug, hostname);

  useEffect(() => {
    if (slug) {
      void fetchPatients();
    }
  }, [slug]);

  const fetchPatients = async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetch(`/api/tenant/${slug}/patients`, {
        credentials: "include",
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to fetch patients");

      const rows = Array.isArray(data) ? data : data?.patients;
      const patientRows = Array.isArray(rows) ? rows.filter(isPatientRole) : [];
      setPatients(patientRows);
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);
      setStats({
        total: patientRows.length,
        active: patientRows.filter((row: Patient) => row.isActive).length,
        inactive: patientRows.filter((row: Patient) => !row.isActive).length,
        newThisMonth: patientRows.filter((row: Patient) => new Date(row.createdAt) >= monthStart).length,
        withPatientRecord: patientRows.filter((row: Patient) => row.patientRecordId).length,
      });
    } catch (fetchError: any) {
      console.error("Failed to fetch patients:", fetchError);
      setError(fetchError?.message || "Failed to fetch patients");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const filteredPatients = useMemo(() => {
    const query = search.trim().toLowerCase();

    return patients.filter((patient) => {
      const matchesStatus = statusFilter === "all" || patient.status === statusFilter;
      const matchesSearch =
        !query ||
        patient.fullName.toLowerCase().includes(query) ||
        patient.email.toLowerCase().includes(query) ||
        String(patient.phone || "").toLowerCase().includes(query) ||
        String(patient.medicalRecordNumber || "").toLowerCase().includes(query);

      return matchesStatus && matchesSearch;
    });
  }, [patients, search, statusFilter]);

  const isHospitalAdmin = user?.role === "hospital_admin"; // Check if user is hospital_admin

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Patient Management"
        title="Patients"
        subtitle="Read-only patient directory for tenant users assigned the patient role."
        actions={
          <>
            {!isHospitalAdmin && ( // Conditionally render button for non-hospital_admin roles
              <Button asChild size="sm">
                <Link href={toTenantPath("/patients/register")}>
                  <UserPlus className="size-4" />
                  New Patient
                </Link>
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={fetchPatients} disabled={refreshing}>
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </>
        }
      />

      {error && (
        <SectionCard className="border-red-200 bg-red-50 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          {error}
        </SectionCard>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Patient Users" value={stats.total} icon={Users} tone="primary" />
        <StatCard title="Active" value={stats.active} icon={UserCheck} tone="success" />
        <StatCard title="With Records" value={stats.withPatientRecord} icon={Activity} tone="warning" />
        <StatCard title="New This Month" value={stats.newThisMonth} icon={Calendar} tone="info" />
      </div>

      <SectionCard title="Directory filters" description="Narrow the patient list by status or search text.">
        <div className="grid gap-3 lg:grid-cols-[1fr_200px]">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search patients by name, email, phone, or MRN..."
              className="h-10 pl-10"
            />
          </div>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as "all" | "active" | "inactive")}
            className="h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
          >
            <option value="all">All statuses</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
        </div>
      </SectionCard>

      <SectionCard title="Patient directory" description="Users with the patient role in this tenant." flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/50 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-5 py-3">Patient</th>
                <th className="px-5 py-3">Contact</th>
                <th className="px-5 py-3">MRN</th>
                <th className="px-5 py-3">Activity</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center">
                    <Loader2 className="mx-auto size-6 animate-spin text-primary" />
                  </td>
                </tr>
              ) : filteredPatients.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center">
                    <Users className="mx-auto mb-2 size-10 text-muted-foreground" />
                    <p className="font-medium text-muted-foreground">No patient users found</p>
                    <p className="mt-1 text-xs text-muted-foreground">Only tenant users assigned the patient role appear here.</p>
                  </td>
                </tr>
              ) : (
                filteredPatients.map((patient) => (
                  <tr key={patient.id} className="transition-colors hover:bg-muted/30">
                    <td className="whitespace-nowrap px-5 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground">
                          <Users className="size-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground">{patient.fullName}</p>
                          <p className="text-xs capitalize text-muted-foreground">{patient.gender || "Gender not recorded"}</p>
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <p className="text-sm text-foreground">{patient.email || "No email"}</p>
                      <p className="text-xs text-muted-foreground">{patient.phone || "No phone"}</p>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <span className="rounded border border-border bg-muted px-2 py-1 font-mono text-[10px] text-foreground">
                        {patient.medicalRecordNumber || "No MRN"}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <p className="text-sm text-foreground">{patient.appointmentCount} appointments</p>
                      <p className="text-xs text-muted-foreground">Last visit: {formatDate(patient.lastVisitAt)}</p>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      <DashboardStatusBadge status={patient.status || "inactive"} />
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {patient.phone ? (
                          <Button asChild variant="ghost" size="sm">
                            <a href={`tel:${patient.phone}`}>
                              <Phone className="size-3" />
                              Call
                            </a>
                          </Button>
                        ) : null}
                        {patient.email ? (
                          <Button asChild variant="ghost" size="sm">
                            <a href={`mailto:${patient.email}`}>
                              <Mail className="size-3" />
                              Email
                            </a>
                          </Button>
                        ) : null}
                        <Button asChild variant="ghost" size="sm">
                          <Link href={toTenantPath(`/patients/${patient.id}`)}>
                            <Eye className="size-3" />
                            View
                          </Link>
                        </Button>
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