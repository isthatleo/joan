"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Badge, Eye, KeyRound, Loader2, Plus, RefreshCw, Search, Shield, Stethoscope, UserCheck, UserX, Users } from "lucide-react";
import { DashboardStatusBadge } from "@/components/zyraos-dashboard";
import { Button, Input, PageHeader, SectionCard, StatCard, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { useTenantPath } from "@/hooks/useTenantPath";

type StaffMember = {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  role: string;
  roleLabel: string;
  department: string;
  title: string;
  employeeId: string;
  isActive: boolean;
  forcePasswordChange: boolean;
  createdAt: string;
};

type StaffStats = {
  total: number;
  active: number;
  inactive: number;
  doctors: number;
  nurses: number;
  admins: number;
  forcePasswordChange: number;
};

const EMPTY_STATS: StaffStats = {
  total: 0,
  active: 0,
  inactive: 0,
  doctors: 0,
  nurses: 0,
  admins: 0,
  forcePasswordChange: 0,
};

function formatDate(value?: string | null) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not recorded";
  return date.toLocaleDateString();
}

export default function StaffManagementPage() {
  const params = useParams();
  const slug = String(params?.slug || "");
  const tenantPath = useTenantPath();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [stats, setStats] = useState<StaffStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<{ email: string; password: string } | null>(null);

  const fetchStaff = async (showRefresh = false) => {
    if (!slug) return;
    if (showRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/tenant/${slug}/staff`, {
        credentials: "include",
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to fetch staff");
      setStaff(Array.isArray(data?.staff) ? data.staff : []);
      setStats(data?.stats || EMPTY_STATS);
    } catch (fetchError: any) {
      console.error("Failed to fetch staff:", fetchError);
      setError(fetchError?.message || "Failed to fetch staff");
      setStaff([]);
      setStats(EMPTY_STATS);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void fetchStaff(false);
  }, [slug]);

  const filteredStaff = useMemo(() => {
    const query = search.trim().toLowerCase();
    return staff.filter((member) => {
      const matchesRole = roleFilter === "all" || member.role === roleFilter;
      const matchesStatus = statusFilter === "all" || (statusFilter === "active" ? member.isActive : !member.isActive);
      const haystack = [
        member.fullName,
        member.email,
        member.phone,
        member.roleLabel,
        member.department,
        member.title,
        member.employeeId,
      ].filter(Boolean).join(" ").toLowerCase();
      return matchesRole && matchesStatus && (!query || haystack.includes(query));
    });
  }, [staff, search, roleFilter, statusFilter]);

  const resetPassword = async (member: StaffMember) => {
    if (!window.confirm(`Generate a temporary password for ${member.fullName}? They will be forced to change it after login.`)) return;
    setBusyId(`reset-${member.id}`);
    setError(null);
    try {
      const response = await fetch(`/api/tenant/${slug}/staff/${member.id}/reset-password`, {
        method: "POST",
        credentials: "include",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to reset password");
      setResetResult({ email: member.email, password: data.temporaryPassword });
      await fetchStaff(true);
    } catch (resetError: any) {
      setError(resetError?.message || "Failed to reset password");
    } finally {
      setBusyId(null);
    }
  };

  const updateStatus = async (member: StaffMember, isActive: boolean) => {
    const action = isActive ? "reactivate" : "deactivate";
    if (!window.confirm(`Are you sure you want to ${action} ${member.fullName}?`)) return;
    setBusyId(`status-${member.id}`);
    setError(null);
    try {
      const response = await fetch(`/api/tenant/${slug}/staff/${member.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ isActive }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to update staff status");
      await fetchStaff(true);
    } catch (statusError: any) {
      setError(statusError?.message || "Failed to update staff status");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        eyebrow="Staff Management"
        title="Staff Directory"
        description="Register staff, manage dashboard access, reset credentials, and deactivate accounts for this tenant."
        actions={
          <>
            <Button onClick={() => fetchStaff(true)} disabled={refreshing || loading} variant="outline">
              <RefreshCw className={`size-4 ${refreshing || loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button asChild variant="outline">
              <Link href={tenantPath("/staff-management/id-cards")}>
                <Badge />
                ID Card Design
              </Link>
            </Button>
            <Button asChild>
              <Link href={tenantPath("/staff-management/new")}>
                <Plus />
                Add Staff Member
              </Link>
            </Button>
          </>
        }
      />

      {error ? (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>
      ) : null}

      {resetResult ? (
        <div className="rounded-2xl border border-warning/30 bg-warning/10 p-4 text-sm text-warning-foreground">
          <p className="font-semibold">Temporary password generated for {resetResult.email}</p>
          <p className="mt-1 font-mono text-base tabular-nums">{resetResult.password}</p>
          <p className="mt-1 text-xs opacity-80">Share this securely. The user must change it immediately after login.</p>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Doctors" value={stats.doctors} icon={Stethoscope} tone="info" />
        <StatCard title="Nurses" value={stats.nurses} icon={UserCheck} tone="success" />
        <StatCard title="Admins" value={stats.admins} icon={Shield} tone="primary" />
        <StatCard title="Total Staff" value={stats.total} icon={Users} tone="warning" />
      </div>

      <SectionCard>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,200px)_minmax(0,180px)]">
          <div className="relative min-w-0">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search staff by name, email, phone, role, employee ID, or department..."
              className="h-10 pl-10"
            />
          </div>
          <select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)} className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring">
            <option value="all">All roles</option>
            <option value="hospital_admin">Hospital Admins</option>
            <option value="doctor">Doctors</option>
            <option value="nurse">Nurses</option>
            <option value="lab_technician">Lab Technicians</option>
            <option value="pharmacist">Pharmacists</option>
            <option value="accountant">Accountants</option>
            <option value="receptionist">Receptionists</option>
          </select>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring">
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>
      </SectionCard>

      <SectionCard title="Staff Roster" description="Access, role assignment, and credential actions for all staff members." className="min-w-0" flush contentClassName="p-0">
        <div className="overflow-x-auto">
          <Table className="min-w-[900px]">
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="px-5 py-3 text-xs uppercase tracking-wider">Staff Member</TableHead>
                <TableHead className="px-5 py-3 text-xs uppercase tracking-wider">Role</TableHead>
                <TableHead className="px-5 py-3 text-xs uppercase tracking-wider">Department</TableHead>
                <TableHead className="px-5 py-3 text-xs uppercase tracking-wider">Access</TableHead>
                <TableHead className="px-5 py-3 text-xs uppercase tracking-wider">Join Date</TableHead>
                <TableHead className="px-5 py-3 text-right text-xs uppercase tracking-wider">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={6} className="py-16 text-center"><Loader2 className="mx-auto size-6 animate-spin text-primary" /></TableCell></TableRow>
              ) : filteredStaff.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="py-16 text-center"><Users className="mx-auto mb-2 size-10 text-muted-foreground" /><p className="font-medium text-muted-foreground">No staff members found</p><p className="mt-1 text-xs text-muted-foreground">Try adjusting your search or filters.</p></TableCell></TableRow>
              ) : (
                filteredStaff.map((member) => (
                  <TableRow key={member.id}>
                    <TableCell className="px-5 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground"><Users className="size-4" /></div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">{member.fullName}</p>
                          <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="px-5 py-3"><span className="inline-flex items-center gap-1.5 rounded-lg border border-primary/20 bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary-soft-foreground">{member.roleLabel}</span></TableCell>
                    <TableCell className="px-5 py-3"><p className="text-sm text-foreground">{member.department || "General"}</p><p className="mt-1 font-mono text-xs text-muted-foreground">{member.employeeId || member.title || "No employee ID"}</p></TableCell>
                    <TableCell className="px-5 py-3"><DashboardStatusBadge status={member.isActive ? "active" : "inactive"} />{member.forcePasswordChange ? <p className="mt-1 text-xs text-warning">Password change required</p> : null}</TableCell>
                    <TableCell className="px-5 py-3"><span className="text-sm text-foreground">{formatDate(member.createdAt)}</span></TableCell>
                    <TableCell className="px-5 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button asChild variant="ghost" size="xs">
                          <Link href={tenantPath(`/staff-management/${member.id}`)}>
                            <Eye />
                            View
                          </Link>
                        </Button>
                        <Button onClick={() => resetPassword(member)} disabled={busyId === `reset-${member.id}`} variant="ghost" size="xs">
                          <KeyRound />
                          Reset
                        </Button>
                        <Button onClick={() => updateStatus(member, !member.isActive)} disabled={busyId === `status-${member.id}`} variant="ghost" size="xs">
                          {member.isActive ? <UserX /> : <UserCheck />}
                          {member.isActive ? "Deactivate" : "Activate"}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </SectionCard>
    </div>
  );
}
