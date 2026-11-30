"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Key, Loader2, Mail, Phone, RefreshCw, ShieldCheck, UserCheck, UserX, Users } from "lucide-react";
import { DashboardDefinitionList, DashboardStatusBadge } from "@/components/zyraos-dashboard";
import { Button, PageHeader, SectionCard, StatCard } from "@/components/ui";
import { useTenantPath } from "@/hooks/useTenantPath";

type Permission = { id: string; key: string; resource: string; action: string; description?: string };
type RoleDetail = { id: string; name: string; label: string; description: string; permissions: Permission[]; isSystem: boolean };
type AccessUserDetail = {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  role: string;
  roleLabel: string;
  roles: string[];
  department?: string;
  isActive: boolean;
  forcePasswordChange: boolean;
  lastActive: string;
  createdAt: string;
  updatedAt: string;
  roleDetails: RoleDetail[];
  permissions: Permission[];
};

export default function UserAccessDetailPage() {
  const params = useParams();
  const slug = String(params?.slug || "");
  const userId = String(params?.userId || "");
  const tenantPath = useTenantPath();
  const [user, setUser] = useState<AccessUserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadUser = async (initial = false) => {
    if (!slug || !userId) return;
    if (initial) setLoading(true);
    setRefreshing(true);
    setError(null);
    try {
      const response = await fetch(`/api/tenant/${slug}/roles/users/${userId}`, { credentials: "include", cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to load user access details");
      setUser(data.user || null);
    } catch (loadError: any) {
      setError(loadError?.message || "Failed to load user access details");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void loadUser(true);
  }, [slug, userId]);

  if (loading) {
    return (
      <SectionCard className="min-h-[50vh]">
        <div className="flex items-center justify-center py-12">
          <Loader2 className="size-7 animate-spin text-primary" />
        </div>
      </SectionCard>
    );
  }

  if (!user) {
    return (
      <div className="space-y-4">
        <Button asChild variant="outline">
          <Link href={tenantPath("/roles")}>
            <ArrowLeft />
            Roles & Permissions
          </Link>
        </Button>
        <SectionCard>
          <div className="py-12 text-center text-sm text-muted-foreground">{error || "User not found."}</div>
        </SectionCard>
      </div>
    );
  }

  const resources = Array.from(new Set(user.permissions.map((permission) => permission.resource))).sort();

  return (
    <div className="space-y-4 sm:space-y-6">
      <PageHeader
        eyebrow="User Access Detail"
        title={user.fullName}
        description={user.email}
        actions={
          <>
            <Button asChild variant="ghost">
              <Link href={tenantPath("/roles")}>
                <ArrowLeft />
                Roles & Permissions
              </Link>
            </Button>
            <Button onClick={() => loadUser()} disabled={refreshing} variant="outline">
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </>
        }
      />

      {error ? <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Primary Role" value={user.roleLabel} subtitle={user.department || "No department"} icon={ShieldCheck} tone="primary" />
        <StatCard title="Access Status" value={user.isActive ? "Active" : "Inactive"} subtitle={user.isActive ? "Can access dashboards" : "Access blocked"} icon={user.isActive ? UserCheck : UserX} tone={user.isActive ? "success" : "destructive"} />
        <StatCard title="Permissions" value={user.permissions.length} subtitle={`${resources.length} protected resources`} icon={Key} tone="info" />
        <StatCard title="Roles" value={user.roleDetails.length} subtitle="Assigned tenant roles" icon={Users} tone="neutral" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
        <SectionCard title="Identity & State" className="min-w-0">
          <DashboardDefinitionList
            items={[
              { label: "Full name", value: user.fullName },
              { label: "Email", value: user.email },
              { label: "Phone", value: user.phone || "Not provided" },
              { label: "Department", value: user.department || "Not assigned" },
              { label: "Password policy", value: user.forcePasswordChange ? "Must change password" : "Current" },
              { label: "Access state", value: <DashboardStatusBadge status={user.isActive ? "active" : "inactive"} /> },
              { label: "Created", value: formatDate(user.createdAt) },
              { label: "Last updated", value: formatDate(user.updatedAt) },
            ]}
          />
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <a href={`mailto:${user.email}`}>
                <Mail />
                Email
              </a>
            </Button>
            {user.phone ? (
              <Button asChild variant="outline" size="sm">
                <a href={`tel:${user.phone}`}>
                  <Phone />
                  Call
                </a>
              </Button>
            ) : null}
          </div>
        </SectionCard>

        <SectionCard title="Assigned Roles" className="min-w-0">
          <div className="space-y-3">
            {user.roleDetails.length ? user.roleDetails.map((role) => (
              <div key={role.id} className="min-w-0 rounded-xl border border-border bg-muted/20 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground">{role.label}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{role.description}</p>
                  </div>
                  <span className="w-fit shrink-0 rounded-lg border border-border bg-muted px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{role.isSystem ? "System" : "Custom"}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {role.permissions.slice(0, 10).map((permission) => <span key={permission.id} className="rounded-lg border border-border bg-muted/60 px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{permission.key}</span>)}
                  {role.permissions.length > 10 ? <span className="rounded-lg border border-border bg-muted/60 px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">+{role.permissions.length - 10} more</span> : null}
                </div>
              </div>
            )) : <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No tenant roles assigned.</div>}
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Effective Permissions" description={`${user.permissions.length} permissions across ${resources.length} protected resources.`}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {user.permissions.map((permission) => (
            <div key={`${permission.id}-${permission.key}`} className="min-w-0 rounded-xl border border-border bg-muted/20 p-4">
              <p className="text-sm font-semibold text-foreground">{permission.key}</p>
              <p className="mt-1 text-xs text-muted-foreground">{permission.description || `${permission.action} ${permission.resource}`}</p>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}

function formatDate(value?: string) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not recorded" : date.toLocaleString();
}
