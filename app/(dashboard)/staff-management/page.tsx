"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpDown,
  Check,
  Filter,
  Loader2,
  MoreHorizontal,
  PieChart,
  Search,
  Upload,
  UserCheck,
  UserPlus,
  UserPlus2,
  Users as UsersIcon,
  UserX,
  X,
} from "lucide-react";
import { useDebounce } from "@/hooks/use-debounce";
import { Button, PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

interface StaffUser {
  id: string;
  email: string;
  fullName?: string | null;
  isActive: boolean;
  role?: string | null;
  createdAt?: string;
  phone?: string | null;
  gender?: string | null;
  avatar?: string | null;
}

const avatarTones = [
  "bg-primary-soft text-primary-soft-foreground",
  "bg-info-soft text-info-soft-foreground",
  "bg-success-soft text-success-soft-foreground",
  "bg-warning-soft text-warning-soft-foreground",
];

function initials(name?: string | null, email?: string) {
  const src = (name || email || "?").trim();
  const parts = src.split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "U";
}

export default function StaffManagementPage() {
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 500);
  const [sortKey, setSortKey] = useState<keyof StaffUser>("fullName");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [roleFilter, setRoleFilter] = useState("all");

  // Bulk Actions
  const [selectedUsers, setSelectedUsers] = useState<Set<string>>(new Set());
  const [bulkInviteOpen, setBulkInviteOpen] = useState(false);
  const [bulkList, setBulkList] = useState("");
  const [bulkRole, setBulkRole] = useState("doctor");
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("limit", "200");
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (statusFilter !== "all") params.set("isActive", statusFilter === "active" ? "true" : "false");
        if (roleFilter !== "all") params.set("role", roleFilter);

        const res = await fetch(`/api/super-admin/users?${params.toString()}`);
        const data = await res.json();
        setUsers(data.users || []);
      } catch (error) {
        console.error("Failed to fetch staff:", error);
      }
      setLoading(false);
    })();
  }, [debouncedSearch, statusFilter, roleFilter]);

  const roles = useMemo(() => Array.from(new Set(users.map(u => u.role).filter(Boolean) as string[])), [users]);

  const stats = useMemo(() => {
    const active = users.filter(u => u.isActive).length;
    return {
      total: users.length,
      active,
      inactive: users.length - active,
      newThis: users.filter(u => {
        if (!u.createdAt) return false;
        const d = new Date(u.createdAt);
        const days = (Date.now() - d.getTime()) / 86400000;
        return days < 30;
      }).length,
      male: users.filter(u => u.gender === "Male").length,
      female: users.filter(u => u.gender === "Female").length,
    };
  }, [users]);

  const filtered = useMemo(() => {
    // Backend handles filtering
    return [...users].sort((a, b) => {
      const av = (a[sortKey] ?? "") as any;
      const bv = (b[sortKey] ?? "") as any;
      const cmp = String(av).localeCompare(String(bv));
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [users, sortKey, sortDir]);

  const toggleSelectAll = () => {
    if (selectedUsers.size === filtered.length) setSelectedUsers(new Set());
    else setSelectedUsers(new Set(filtered.map(u => u.id)));
  };

  const toggleSelect = (id: string) => {
    const next = new Set(selectedUsers);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedUsers(next);
  };

  const startBulkInvite = async () => {
    setInviting(true);
    // Simulation of bulk invite
    await new Promise(r => setTimeout(r, 1500));
    setInviting(false);
    setBulkInviteOpen(false);
    setBulkList("");
  };

  const toggleSort = (k: keyof StaffUser) => {
    if (k === sortKey) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(k); setSortDir("asc"); }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="ADMINISTRATION / STAFF"
        title="Staff Directory"
        subtitle="Comprehensive staff records and real-time status."
        className="mb-0"
        actions={
          <>
            <Button variant="outline" onClick={() => setBulkInviteOpen(true)}>
              <UserPlus2 className="size-4" /> Bulk Invite
            </Button>
            <Button>
              <UserPlus className="size-4" /> New Staff
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard title="Total Staff" value={stats.total} icon={UsersIcon} tone="primary" />
        <StatCard title="Active" value={stats.active} icon={UserCheck} tone="success" />
        <StatCard title="Inactive" value={stats.inactive} icon={UserX} tone="neutral" />
        <StatCard title="New This Month" value={stats.newThis} icon={UserPlus2} tone="info" />
        <StatCard title="Gender Ratio" value={`${stats.male}M / ${stats.female}F`} icon={PieChart} tone="primary" />
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="min-w-[260px] flex-1 relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by name, email or role..."
            className="h-10 w-full rounded-lg border border-border bg-card pl-10 pr-3 text-sm text-foreground shadow-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>
        <select
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value as any)}
          className="h-10 rounded-lg border border-border bg-card px-4 text-sm text-foreground shadow-sm"
        >
          <option value="all">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        <select
          value={roleFilter}
          onChange={e => setRoleFilter(e.target.value)}
          className="h-10 rounded-lg border border-border bg-card px-4 text-sm text-foreground shadow-sm"
        >
          <option value="all">All Roles</option>
          {roles.map(r => <option key={r} value={r}>{r}</option>)}
        </select>
        <Button variant="outline" className="h-10">
          <Filter className="size-4" /> Filters
        </Button>
        <Button variant="outline" className="h-10">
          <Upload className="size-4" /> Import
        </Button>
      </div>

      <SectionCard title="Staff Records" description="Directory and account status" flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y border-border bg-muted/40">
              <tr className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <th className="w-12 px-4 py-3 text-left"><input type="checkbox" checked={selectedUsers.size === filtered.length && filtered.length > 0} onChange={toggleSelectAll} className="rounded border-border" /></th>
                <th className="px-4 py-3 text-left">Photo</th>
                <th className="cursor-pointer px-4 py-3 text-left" onClick={() => toggleSort("id")}><span className="inline-flex items-center gap-1">Staff ID <ArrowUpDown className="size-3" /></span></th>
                <th className="cursor-pointer px-4 py-3 text-left" onClick={() => toggleSort("fullName")}><span className="inline-flex items-center gap-1">Full Name <ArrowUpDown className="size-3" /></span></th>
                <th className="px-4 py-3 text-left">Role</th>
                <th className="cursor-pointer px-4 py-3 text-left" onClick={() => toggleSort("email")}><span className="inline-flex items-center gap-1">Email <ArrowUpDown className="size-3" /></span></th>
                <th className="px-4 py-3 text-left">Phone</th>
                <th className="cursor-pointer px-4 py-3 text-left" onClick={() => toggleSort("createdAt")}><span className="inline-flex items-center gap-1">Joined <ArrowUpDown className="size-3" /></span></th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="w-12 px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading && (
                <tr><td colSpan={10} className="p-12 text-center text-sm text-muted-foreground">Loading staff...</td></tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr><td colSpan={10} className="p-12 text-center text-sm text-muted-foreground">No staff found.</td></tr>
              )}
              {filtered.map((u, i) => {
                const toneClass = avatarTones[i % avatarTones.length];
                const rowKey = u.id || `staff-${i}`;
                return (
                  <tr key={rowKey} className={`transition-colors hover:bg-muted/30 ${selectedUsers.has(u.id) ? "bg-primary-soft/30" : ""}`}>
                    <td className="px-4 py-3"><input type="checkbox" checked={selectedUsers.has(u.id)} onChange={() => toggleSelect(u.id)} className="rounded border-border" /></td>
                    <td className="px-4 py-3">
                      {u.avatar ? (
                        <img src={u.avatar} alt={u.fullName || ""} className="size-9 rounded-full object-cover" />
                      ) : (
                        <div className={`flex size-9 items-center justify-center rounded-full text-xs font-medium ${toneClass}`}>
                          {initials(u.fullName, u.email)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums text-muted-foreground">S-{u.id.slice(0, 4).toUpperCase()}</td>
                    <td className="px-4 py-3 font-medium text-foreground">{u.fullName || "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{u.role || "Staff"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{u.email}</td>
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">{u.phone || "—"}</td>
                    <td className="px-4 py-3 tabular-nums text-muted-foreground">{u.createdAt ? new Date(u.createdAt).toLocaleDateString() : "—"}</td>
                    <td className="px-4 py-3">
                      <StatusPill tone={u.isActive ? "success" : "neutral"} withDot>
                        {u.isActive ? "Active" : "Inactive"}
                      </StatusPill>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground"><MoreHorizontal className="size-4" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* Bulk Invite Modal */}
      {bulkInviteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-border bg-gradient-to-r from-primary/[0.03] to-transparent px-6 py-4">
              <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-foreground">Bulk Invite Staff</h2>
              <button onClick={() => setBulkInviteOpen(false)} className="text-muted-foreground hover:text-foreground"><X className="size-5" /></button>
            </div>
            <div className="space-y-4 p-6">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Email Addresses (one per line)</label>
                <textarea
                  value={bulkList}
                  onChange={e => setBulkList(e.target.value)}
                  placeholder="doctor.smith@hospital.com&#10;nurse.jane@hospital.com"
                  className="h-32 w-full resize-none rounded-lg border border-border bg-card p-3 text-sm text-foreground shadow-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Assign Role</label>
                <select
                  value={bulkRole}
                  onChange={e => setBulkRole(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground shadow-sm"
                >
                  <option value="doctor">Doctor</option>
                  <option value="nurse">Nurse</option>
                  <option value="receptionist">Receptionist</option>
                  <option value="accountant">Accountant</option>
                  <option value="pharmacist">Pharmacist</option>
                </select>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-border bg-muted/30 px-6 py-4">
              <Button variant="ghost" onClick={() => setBulkInviteOpen(false)}>Cancel</Button>
              <Button onClick={startBulkInvite} disabled={!bulkList.trim() || inviting}>
                {inviting ? <><Loader2 className="size-4 animate-spin" /> Sending...</> : <><Check className="size-4" /> Send Invites</>}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
