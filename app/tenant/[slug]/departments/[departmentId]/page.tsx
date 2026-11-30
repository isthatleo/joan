"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Activity, ArrowLeft, Bed, Building2, Loader2, RefreshCw, Settings, Users, Wrench } from "lucide-react";
import { DashboardDefinitionList, DashboardStatusBadge } from "@/components/zyraos-dashboard";
import { Button, PageHeader, SectionCard, StatCard } from "@/components/ui";
import { useTenantPath } from "@/hooks/useTenantPath";

type Department = {
  id: string;
  name: string;
  description: string;
  category: string;
  level: string;
  headOfDepartment: string;
  totalStaff: number;
  activeStaff: number;
  beds: number;
  occupiedBeds: number;
  patients: number;
  utilization: number;
  status: string;
  budget: number;
  equipmentCount: number;
  lastMaintenance: string;
  createdAt?: string;
  updatedAt?: string;
};

export default function DepartmentDetailsPage() {
  const params = useParams();
  const tenantPath = useTenantPath();
  const slug = String(params?.slug || "");
  const departmentId = String(params?.departmentId || "");
  const [department, setDepartment] = useState<Department | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchDepartment = async (initial = false) => {
    if (!slug || !departmentId) return;
    if (initial) setLoading(true);
    setRefreshing(true);
    setError(null);
    try {
      const response = await fetch(`/api/tenant/${slug}/departments/${departmentId}`, { credentials: "include", cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to fetch department");
      setDepartment(data.department || null);
    } catch (fetchError: any) {
      setError(fetchError?.message || "Failed to fetch department");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDepartment(true);
  }, [slug, departmentId]);

  if (loading) {
    return (
      <SectionCard className="min-h-[50vh]">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="size-7 animate-spin text-primary" />
        </div>
      </SectionCard>
    );
  }

  if (!department) {
    return (
      <div className="space-y-4">
        <Button asChild variant="outline">
          <Link href={tenantPath("/departments")}>
            <ArrowLeft />
            Departments
          </Link>
        </Button>
        <SectionCard>
          <div className="py-12 text-center text-sm text-muted-foreground">{error || "Department not found."}</div>
        </SectionCard>
      </div>
    );
  }

  const status = String(department.status || "inactive").toLowerCase();

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        eyebrow={`${department.category} / ${department.level}`}
        title={department.name}
        description={department.description}
        actions={
          <>
            <Button asChild variant="ghost">
              <Link href={tenantPath("/departments")}>
                <ArrowLeft />
                Departments
              </Link>
            </Button>
            <Button onClick={() => fetchDepartment()} disabled={refreshing} variant="outline">
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </>
        }
      />

      {error ? <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Active Staff" value={`${department.activeStaff}/${department.totalStaff}`} subtitle="Assigned staff coverage" icon={Users} tone="primary" />
        <StatCard title="Beds" value={`${department.occupiedBeds}/${department.beds}`} subtitle={`${department.utilization}% utilization`} icon={Bed} tone="info" />
        <StatCard title="Equipment" value={department.equipmentCount.toLocaleString()} subtitle="Tracked equipment count" icon={Wrench} tone="warning" />
        <StatCard title="Patients" value={department.patients.toLocaleString()} subtitle="Linked patient activity" icon={Activity} tone="success" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-3">
        <SectionCard
          title="Operational Profile"
          leadIcon={<Building2 className="size-4" />}
          className="min-w-0 xl:col-span-2"
        >
          <DashboardDefinitionList
            items={[
              { label: "Head of department", value: department.headOfDepartment },
              { label: "Status", value: <DashboardStatusBadge status={status} /> },
              { label: "Monthly budget", value: `$${department.budget.toLocaleString()}`, mono: true },
              { label: "Last maintenance", value: department.lastMaintenance || "Not recorded", mono: true },
              { label: "Created", value: department.createdAt ? new Date(department.createdAt).toLocaleDateString() : "Not recorded" },
              { label: "Last updated", value: department.updatedAt ? new Date(department.updatedAt).toLocaleDateString() : "Not recorded" },
            ]}
          />
        </SectionCard>

        <SectionCard title="Admin Actions" leadIcon={<Settings className="size-4" />} className="min-w-0">
          <div className="flex flex-col gap-2">
            <Button asChild variant="outline" className="w-full justify-start">
              <Link href={tenantPath("/staff-management/new")}>Assign new staff member</Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-start">
              <Link href={tenantPath("/staff-management")}>Review staff allocation</Link>
            </Button>
            <Button asChild variant="outline" className="w-full justify-start">
              <Link href={tenantPath("/departments")}>Return to department grid</Link>
            </Button>
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Bed Utilization">
        <div className="flex flex-col gap-2 text-sm sm:flex-row sm:items-center sm:justify-between">
          <span className="font-medium text-foreground">Bed utilization</span>
          <span className="font-mono text-xs tabular-nums text-muted-foreground">{department.utilization}%</span>
        </div>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-muted">
          <div
            className={`h-3 rounded-full ${department.utilization >= 90 ? "bg-red-500" : department.utilization >= 75 ? "bg-yellow-500" : "bg-green-500"}`}
            style={{ width: `${Math.min(100, department.utilization)}%` }}
          />
        </div>
      </SectionCard>
    </div>
  );
}
