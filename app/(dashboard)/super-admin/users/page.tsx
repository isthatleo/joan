"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, Download, RotateCcw, ArrowUpDown, MoreHorizontal, Users as UsersIcon, UserCheck, UserX, UserPlus2, Shield } from "lucide-react";
import { useDebounce } from "@/hooks/use-debounce";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

interface SAUser {
  id: string;
  email: string;
  fullName?: string | null;
  isActive: boolean;
  avatar?: string | null;
  role?: string | null;
  createdAt?: string;
}

function initials(name?: string | null, email?: string) {
  const src = (name || email || "?").trim();
  const parts = src.split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "U";
}

export default function SuperAdminUsersPage() {
  const [users, setUsers] = useState<SAUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 500);
  const [sortKey, setSortKey] = useState<keyof SAUser>("fullName");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("limit", "500");
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (roleFilter !== "all") params.set("role", roleFilter);
        if (statusFilter !== "all") params.set("isActive", statusFilter);

        const res = await fetch(`/api/super-admin/users?${params.toString()}`);
        const data = await res.json();
        setUsers(data.users || []);
      } catch (error) {
        console.error("Failed to fetch users:", error);
      }
      setLoading(false);
    })();
  }, [debouncedSearch, roleFilter, statusFilter]);

  const roles = useMemo(() => {
    // We might need to fetch all available roles separately for the filter if the current users list is filtered
    // For now, let's keep it based on the loaded users or a hardcoded list if needed
    return Array.from(new Set(users.map(u => u.role).filter(Boolean) as string[]));
  }, [users]);

  const stats = useMemo(() => {
    const active = users.filter(u => u.isActive).length;
    return {
      total: users.length,
      active,
      inactive: users.length - active,
      newThis: users.filter(u => u.createdAt && (Date.now() - new Date(u.createdAt).getTime()) / 86400000 < 30).length,
      roles: roles.length,
    };
  }, [users, roles]);

  const filtered = useMemo(() => {
    // Backend already filters by search, role and status. 
    // We only need to sort here if we want client-side sorting on the fetched 500 records.
    return [...users].sort((a, b) => {
      const av = String(a[sortKey] ?? "");
      const bv = String(b[sortKey] ?? "");
      return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
    });
  }, [users, sortKey, sortDir]);

  const toggleSort = (k: keyof SAUser) => {
    if (k === sortKey) setSortDir(d => d === "asc" ? "desc" : "asc");
    else { setSortKey(k); setSortDir("asc"); }
  };

  const resetFilters = () => {
    setSearch("");
    setRoleFilter("all");
    setStatusFilter("all");
  };

  const exportCsv = () => {
    const rows = [
      ["Full Name", "Email", "Role", "Status", "Joined"],
      ...filtered.map((u) => [
        u.fullName || "",
        u.email,
        u.role || "",
        u.isActive ? "Active" : "Inactive",
        u.createdAt ? new Date(u.createdAt).toISOString() : "",
      ]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `super-admin-users-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        eyebrow="PLATFORM / USER DIRECTORY"
        title="User Directory"
        subtitle="All platform users across every tenant."
        actions={
          <button onClick={exportCsv} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground shadow-sm transition hover:bg-muted">
            <Download className="size-4" /> Export Users
          </button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard title="Total Users" value={stats.total} subtitle="Across the platform" icon={UsersIcon} tone="primary" />
        <StatCard title="Active" value={stats.active} subtitle="Currently enabled" icon={UserCheck} tone="success" />
        <StatCard title="Inactive" value={stats.inactive} subtitle="Currently disabled" icon={UserX} tone="neutral" />
        <StatCard title="New This Month" value={stats.newThis} subtitle="Joined in last 30 days" icon={UserPlus2} tone="info" />
        <StatCard title="Roles" value={stats.roles} subtitle="Distinct assignments" icon={Shield} tone="warning" />
      </div>

      <SectionCard title="Directory Filters" description="Search and narrow the platform user list.">
        <div className="flex flex-wrap gap-3">
          <div className="min-w-[260px] flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search by name, email or role..."
              className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-3 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
            />
          </div>
          <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)} className="h-10 rounded-lg border border-border bg-background px-4 text-sm text-foreground focus:border-primary focus:outline-none">
            <option value="all">All Roles</option>
            {roles.map(r => <option key={r} value={r}>{r}</option>)}
          </select>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="h-10 rounded-lg border border-border bg-background px-4 text-sm text-foreground focus:border-primary focus:outline-none">
            <option value="all">All Status</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
          </select>
          <button onClick={resetFilters} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-background px-4 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground">
            <RotateCcw className="size-4" /> Reset
          </button>
        </div>
      </SectionCard>

      <SectionCard title="Users" description="Platform accounts with access to workspace operations." flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/50 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
              <tr>
                <th className="p-4 text-left w-12"><input type="checkbox" className="rounded border-border bg-background" /></th>
                <th className="p-4 text-left">Photo</th>
                <th className="p-4 text-left cursor-pointer" onClick={() => toggleSort("fullName")}><span className="inline-flex items-center gap-1">Full Name <ArrowUpDown className="size-3" /></span></th>
                <th className="p-4 text-left cursor-pointer" onClick={() => toggleSort("email")}><span className="inline-flex items-center gap-1">Email <ArrowUpDown className="size-3" /></span></th>
                <th className="p-4 text-left">Role</th>
                <th className="p-4 text-left cursor-pointer" onClick={() => toggleSort("createdAt")}><span className="inline-flex items-center gap-1">Joined <ArrowUpDown className="size-3" /></span></th>
                <th className="p-4 text-left">Status</th>
                <th className="p-4 w-12"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading && <tr><td colSpan={8} className="p-12 text-center text-muted-foreground">Loading users...</td></tr>}
              {!loading && filtered.length === 0 && <tr><td colSpan={8} className="p-12 text-center text-muted-foreground">No users found.</td></tr>}
              {filtered.map((u, i) => {
                // Use a composite key in case there are still unexpected duplicates from other sources, 
                // or if u.id is missing (though it shouldn't be).
                const rowKey = u.id || `user-${i}`;
                return (
                  <tr key={rowKey} className="transition-colors hover:bg-muted/40">
                    <td className="p-4"><input type="checkbox" className="rounded border-border bg-background" /></td>
                    <td className="p-4">
                      {u.avatar ? (
                        <img src={u.avatar} alt={u.fullName || ""} className="size-9 rounded-full object-cover" />
                      ) : (
                        <div className="flex size-9 items-center justify-center rounded-full bg-primary-soft text-xs font-medium text-primary-soft-foreground">
                          {initials(u.fullName, u.email)}
                        </div>
                      )}
                    </td>
                    <td className="p-4 font-medium text-foreground">{u.fullName || "—"}</td>
                    <td className="p-4 text-muted-foreground">{u.email}</td>
                    <td className="p-4 text-muted-foreground">{u.role || "—"}</td>
                    <td className="p-4 text-muted-foreground tabular-nums">{u.createdAt ? new Date(u.createdAt).toLocaleDateString() : "—"}</td>
                    <td className="p-4"><StatusPill tone={u.isActive ? "success" : "neutral"} withDot>{u.isActive ? "Active" : "Inactive"}</StatusPill></td>
                    <td className="p-4 text-muted-foreground"><MoreHorizontal className="size-4" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
