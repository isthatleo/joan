"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { AlertTriangle, Check, Edit, Eye, Filter, Key, Loader2, Plus, RefreshCw, Search, Shield, ShieldCheck, Trash2, UserPlus, Users, X } from "lucide-react";
import { DashboardStatusBadge } from "@/components/zyraos-dashboard";
import { Button, Card, Input, PageHeader, SectionCard, StatCard, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui";
import { useTenantPath } from "@/hooks/useTenantPath";

type Permission = { id: string; key: string; resource: string; action: string; description?: string };
type Role = { id: string; name: string; label: string; description: string; userCount: number; permissions: Permission[]; permissionIds: string[]; createdAt: string; isSystem: boolean };
type AccessUser = { id: string; fullName: string; email: string; phone?: string; avatar?: string | null; role: string; roleLabel: string; roles: string[]; department?: string; isActive: boolean; forcePasswordChange: boolean; lastActive: string };
type MatrixRow = { resource: string; permissions: Permission[]; actions: Record<string, boolean>; assignedRoles: string[] };
type Stats = { totalRoles: number; systemRoles: number; customRoles: number; totalPermissions: number; resources: number; users: number; activeUsers: number };

const EMPTY_STATS: Stats = { totalRoles: 0, systemRoles: 0, customRoles: 0, totalPermissions: 0, resources: 0, users: 0, activeUsers: 0 };

export default function RolesPermissionsPage() {
  const params = useParams();
  const slug = String(params?.slug || "");
  const tenantPath = useTenantPath();
  const [roles, setRoles] = useState<Role[]>([]);
  const [permissions, setPermissions] = useState<Permission[]>([]);
  const [permissionMatrix, setPermissionMatrix] = useState<MatrixRow[]>([]);
  const [users, setUsers] = useState<AccessUser[]>([]);
  const [stats, setStats] = useState<Stats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<"roles" | "permissions" | "users">("roles");
  const [search, setSearch] = useState("");
  const [resourceFilter, setResourceFilter] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [showCreateRole, setShowCreateRole] = useState(false);
  const [roleName, setRoleName] = useState("");
  const [roleDescription, setRoleDescription] = useState("");
  const [selectedPermissionIds, setSelectedPermissionIds] = useState<string[]>([]);
  const [editingRole, setEditingRole] = useState<Role | null>(null);

  const loadAccessControl = async (initial = false) => {
    if (!slug) return;
    if (initial) setLoading(true);
    setRefreshing(true);
    setError(null);
    try {
      const response = await fetch(`/api/tenant/${slug}/roles`, { credentials: "include", cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to load roles and permissions");
      setRoles(Array.isArray(data?.roles) ? data.roles : []);
      setPermissions(Array.isArray(data?.permissions) ? data.permissions : []);
      setPermissionMatrix(Array.isArray(data?.permissionMatrix) ? data.permissionMatrix : []);
      setUsers(Array.isArray(data?.users) ? data.users : []);
      setStats(data?.stats || EMPTY_STATS);
    } catch (loadError: any) {
      setError(loadError?.message || "Failed to load roles and permissions");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadAccessControl(true);
  }, [slug]);

  const resources = useMemo(() => Array.from(new Set(permissions.map((permission) => permission.resource))).sort(), [permissions]);
  const query = search.trim().toLowerCase();
  const filteredRoles = roles.filter((role) => !query || [role.label, role.name, role.description].some((value) => value.toLowerCase().includes(query)));
  const filteredMatrix = permissionMatrix.filter((row) => {
    const matchesSearch = !query || [row.resource, ...row.permissions.map((permission) => permission.key)].some((value) => value.toLowerCase().includes(query));
    return matchesSearch && (resourceFilter === "all" || row.resource === resourceFilter);
  });
  const filteredUsers = users.filter((user) => !query || [user.fullName, user.email, user.roleLabel, user.department || ""].some((value) => value.toLowerCase().includes(query)));

  const togglePermission = (permissionId: string) => {
    setSelectedPermissionIds((current) => current.includes(permissionId) ? current.filter((id) => id !== permissionId) : [...current, permissionId]);
  };

  const openCreateRole = () => {
    setEditingRole(null);
    setRoleName("");
    setRoleDescription("");
    setSelectedPermissionIds([]);
    setShowCreateRole(true);
  };

  const openEditRole = (role: Role) => {
    setEditingRole(role);
    setRoleName(role.label);
    setRoleDescription(role.description);
    setSelectedPermissionIds(role.permissionIds || role.permissions.map((permission) => permission.id));
    setShowCreateRole(true);
  };

  const saveRole = async () => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch(editingRole ? `/api/tenant/${slug}/roles/${editingRole.id}` : `/api/tenant/${slug}/roles`, {
        method: editingRole ? "PATCH" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: roleName, description: roleDescription, permissionIds: selectedPermissionIds }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to save role");
      setSuccess(editingRole ? "Role permissions updated." : "Role created.");
      setShowCreateRole(false);
      await loadAccessControl();
    } catch (saveError: any) {
      setError(saveError?.message || "Failed to save role");
    } finally {
      setBusy(false);
    }
  };

  const deleteRole = async (role: Role) => {
    if (!window.confirm(`Delete ${role.label}? This only works when no users are assigned to the role.`)) return;
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch(`/api/tenant/${slug}/roles/${role.id}`, { method: "DELETE", credentials: "include" });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to delete role");
      setSuccess("Role deleted.");
      await loadAccessControl();
    } catch (deleteError: any) {
      setError(deleteError?.message || "Failed to delete role");
    } finally {
      setBusy(false);
    }
  };

  const updateUserRole = async (userId: string, roleId: string) => {
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const response = await fetch(`/api/tenant/${slug}/roles/users/${userId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ roleId }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to update user role");
      setSuccess("User role updated.");
      await loadAccessControl();
    } catch (updateError: any) {
      setError(updateError?.message || "Failed to update user role");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        eyebrow="Access Control"
        title="Roles & Permissions"
        description="Manage tenant roles, permission scopes, and user access for the hospital dashboard."
        actions={
          <>
            <Button onClick={() => loadAccessControl()} disabled={refreshing} variant="outline">
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button onClick={openCreateRole}>
              <Plus />
              Add Role
            </Button>
          </>
        }
      />

      {error ? <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div> : null}
      {success ? <div className="rounded-2xl border border-success/30 bg-success/10 p-4 text-sm text-success">{success}</div> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Roles" value={stats.totalRoles} subtitle={`${stats.customRoles} custom roles`} icon={ShieldCheck} tone="primary" />
        <StatCard title="Permissions" value={stats.totalPermissions} subtitle={`${stats.resources} resources protected`} icon={Key} tone="info" />
        <StatCard title="Users" value={stats.users} subtitle={`${stats.activeUsers} active users`} icon={Users} tone="success" />
        <StatCard title="System Roles" value={stats.systemRoles} subtitle="Protected default access profiles" icon={Shield} tone="neutral" />
      </div>

      <SectionCard className="py-0" contentClassName="px-2 sm:px-4">
        <nav className="flex gap-4 overflow-x-auto sm:gap-8">
          {[
            { id: "roles", label: "Roles", icon: ShieldCheck },
            { id: "permissions", label: "Permissions", icon: Key },
            { id: "users", label: "User Management", icon: Users },
          ].map((tab) => (
            <button key={tab.id} onClick={() => setActiveTab(tab.id as typeof activeTab)} className={`flex shrink-0 items-center gap-2 border-b-2 px-1 py-4 text-sm font-medium transition-colors ${activeTab === tab.id ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              <tab.icon className="size-4" />
              {tab.label}
            </button>
          ))}
        </nav>
      </SectionCard>

      <SectionCard>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,220px)]">
          <div className="relative min-w-0">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Search roles, permissions, users..." value={search} onChange={(event) => setSearch(event.target.value)} className="h-10 pl-10" />
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <Filter className="size-4 shrink-0 text-muted-foreground" />
            <select value={resourceFilter} onChange={(event) => setResourceFilter(event.target.value)} className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring">
              <option value="all">All resources</option>
              {resources.map((resource) => <option key={resource} value={resource}>{resource}</option>)}
            </select>
          </div>
        </div>
      </SectionCard>

      {loading ? (
        <div className="flex items-center justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>
      ) : (
        <>
          {activeTab === "roles" ? <RolesTab roles={filteredRoles} onEdit={openEditRole} onDelete={deleteRole} busy={busy} /> : null}
          {activeTab === "permissions" ? <PermissionsTab matrix={filteredMatrix} roles={roles} onEditRole={openEditRole} /> : null}
          {activeTab === "users" ? <UsersTab users={filteredUsers} roles={roles} tenantPath={tenantPath} onRoleChange={updateUserRole} busy={busy} /> : null}
        </>
      )}

      {showCreateRole ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="max-h-[90vh] w-full max-w-4xl gap-4 overflow-y-auto rounded-2xl border border-border bg-card p-4 shadow-xl sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary-soft-foreground">Role Editor</p>
                <h2 className="mt-1 text-xl font-semibold text-foreground">{editingRole ? `Edit ${editingRole.label}` : "Add Role"}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{editingRole ? "Update the permission scope for this role." : "Create a custom tenant role and assign permission scopes."}</p>
              </div>
              <Button onClick={() => setShowCreateRole(false)} variant="ghost" size="icon-sm" aria-label="Close role editor"><X className="size-4" /></Button>
            </div>
            {!editingRole ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="min-w-0 space-y-1"><span className="text-sm font-medium">Role name</span><Input value={roleName} onChange={(event) => setRoleName(event.target.value)} className="h-10" /></label>
                <label className="min-w-0 space-y-1"><span className="text-sm font-medium">Description</span><Input value={roleDescription} onChange={(event) => setRoleDescription(event.target.value)} className="h-10" /></label>
              </div>
            ) : null}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {permissions.map((permission) => (
                <button key={permission.id} type="button" onClick={() => togglePermission(permission.id)} className={`min-w-0 rounded-xl border p-3 text-left transition-colors ${selectedPermissionIds.includes(permission.id) ? "border-primary/40 bg-primary-soft text-primary-soft-foreground" : "border-border hover:bg-muted/50"}`}>
                  <p className="text-sm font-semibold">{permission.key}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{permission.description || `${permission.action} ${permission.resource}`}</p>
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2 border-t border-border pt-5 sm:flex-row sm:justify-end">
              <Button onClick={() => setShowCreateRole(false)} variant="outline">Cancel</Button>
              <Button onClick={saveRole} disabled={busy || (!editingRole && !roleName.trim())}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : null}
                Save Role
              </Button>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

function RolesTab({ roles, onEdit, onDelete, busy }: { roles: Role[]; onEdit: (role: Role) => void; onDelete: (role: Role) => void; busy: boolean }) {
  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {roles.map((role) => (
          <SectionCard
            key={role.id}
            title={role.label}
            description={`${role.userCount} users, ${role.permissions.length} permissions`}
            leadIcon={<ShieldCheck className="size-4" />}
            className="min-w-0"
            actions={
              <div className="flex gap-1">
                <Button onClick={() => onEdit(role)} disabled={busy} variant="ghost" size="icon-sm" aria-label={`Edit ${role.label}`}><Edit className="size-4" /></Button>
                {!role.isSystem ? <Button onClick={() => onDelete(role)} disabled={busy} variant="ghost" size="icon-sm" aria-label={`Delete ${role.label}`} className="text-destructive hover:text-destructive"><Trash2 className="size-4" /></Button> : null}
              </div>
            }
          >
            <p className="text-sm text-muted-foreground">{role.description}</p>
            <div className="flex flex-wrap gap-1">
              {role.permissions.slice(0, 6).map((permission, index) => <span key={`${role.id}-${permission.id}-${index}`} className="rounded-lg border border-border bg-muted/60 px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{permission.key}</span>)}
              {role.permissions.length > 6 ? <span className="rounded-lg border border-border bg-muted/60 px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">+{role.permissions.length - 6} more</span> : null}
            </div>
          </SectionCard>
        ))}
      </div>
      <div className="rounded-2xl border border-info/30 bg-info/10 p-4 text-sm text-info">
        <div className="flex gap-3"><AlertTriangle className="mt-0.5 size-5 shrink-0" /><p>System roles are protected from deletion. Permission scopes can still be reviewed and updated by hospital admins with role-management access.</p></div>
      </div>
    </div>
  );
}

function PermissionsTab({ matrix, roles, onEditRole }: { matrix: MatrixRow[]; roles: Role[]; onEditRole: (role: Role) => void }) {
  return (
    <SectionCard title="Permission Matrix" description="Resource actions and the roles currently carrying each permission scope." className="min-w-0" flush contentClassName="p-0">
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow>
            <TableHead className="px-4 py-3 text-xs uppercase tracking-wider">Resource</TableHead>
            <TableHead className="px-4 py-3 text-center text-xs uppercase tracking-wider">Create</TableHead>
            <TableHead className="px-4 py-3 text-center text-xs uppercase tracking-wider">Read</TableHead>
            <TableHead className="px-4 py-3 text-center text-xs uppercase tracking-wider">Update</TableHead>
            <TableHead className="px-4 py-3 text-center text-xs uppercase tracking-wider">Delete</TableHead>
            <TableHead className="px-4 py-3 text-xs uppercase tracking-wider">Assigned Roles</TableHead>
            <TableHead className="px-4 py-3 text-center text-xs uppercase tracking-wider">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {matrix.map((row) => (
            <TableRow key={row.resource}>
              <TableCell className="px-4 py-3 font-medium capitalize">{row.resource}</TableCell>
              {["create", "read", "update", "delete"].map((action) => (
                <TableCell key={action} className="px-4 py-3 text-center">
                  {row.actions[action] ? <span className="inline-flex size-8 items-center justify-center rounded-lg bg-success/10 text-success"><Check className="size-4" /></span> : <span className="inline-flex size-8 items-center justify-center rounded-lg bg-muted text-muted-foreground"><X className="size-4" /></span>}
                </TableCell>
              ))}
              <TableCell className="px-4 py-3">
                <div className="flex flex-wrap gap-1">
                  {row.assignedRoles.slice(0, 4).map((role) => <span key={role} className="rounded-lg border border-primary/20 bg-primary-soft px-2 py-1 text-xs font-medium text-primary-soft-foreground">{role}</span>)}
                  {row.assignedRoles.length > 4 ? <span className="rounded-lg border border-border bg-muted px-2 py-1 text-xs font-medium">+{row.assignedRoles.length - 4}</span> : null}
                </div>
              </TableCell>
              <TableCell className="px-4 py-3 text-center">
                <Button onClick={() => roles[0] && onEditRole(roles[0])} variant="outline" size="xs"><Edit className="size-3" /> Manage</Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </SectionCard>
  );
}

function UsersTab({ users, roles, tenantPath, onRoleChange, busy }: { users: AccessUser[]; roles: Role[]; tenantPath: (path: string) => string; onRoleChange: (userId: string, roleId: string) => void; busy: boolean }) {
  return (
    <SectionCard
      title="User Management"
      description="Review users, open access details, and change tenant role assignment."
      className="min-w-0"
      flush
      contentClassName="p-0"
      actions={
        <Button asChild>
          <Link href={tenantPath("/staff-management/new")}>
            <UserPlus />
            Add Staff User
          </Link>
        </Button>
      }
    >
      <div className="divide-y divide-border">
        {users.map((user) => {
          const selectedRole = roles.find((role) => user.roles.includes(role.name) || user.role === role.name)?.id || "";
          return (
            <div key={user.id} className="grid grid-cols-1 gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,220px)_minmax(0,180px)_auto] lg:items-center">
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar user={user} />
                <div className="min-w-0">
                  <p className="truncate font-semibold text-foreground">{user.fullName}</p>
                  <p className="truncate text-sm text-muted-foreground">{user.email}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{user.department || "No department"} {user.forcePasswordChange ? " / password change required" : ""}</p>
                </div>
              </div>
              <select value={selectedRole} onChange={(event) => onRoleChange(user.id, event.target.value)} disabled={busy} className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm outline-none disabled:opacity-60">
                <option value="">Unassigned</option>
                {roles.map((role) => <option key={role.id} value={role.id}>{role.label}</option>)}
              </select>
              <div className="min-w-0">
                <DashboardStatusBadge status={user.isActive ? "active" : "inactive"} />
                <p className="mt-1 text-xs text-muted-foreground">Last updated {formatDate(user.lastActive)}</p>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link href={tenantPath(`/roles/users/${user.id}`)}>
                  <Eye />
                  View
                </Link>
              </Button>
            </div>
          );
        })}
      </div>
    </SectionCard>
  );
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "U";
}

function UserAvatar({ user }: { user: AccessUser }) {
  if (user.avatar) {
    return (
      <img
        src={user.avatar}
        alt={`${user.fullName} profile`}
        className="size-10 shrink-0 rounded-lg border border-border object-cover"
        referrerPolicy="no-referrer"
      />
    );
  }

  return (
    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-sm font-semibold text-primary-soft-foreground">
      {initials(user.fullName)}
    </div>
  );
}

function formatDate(value?: string) {
  if (!value) return "not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "not recorded" : date.toLocaleDateString();
}
