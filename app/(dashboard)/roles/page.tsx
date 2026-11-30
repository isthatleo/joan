"use client";

import { useEffect, useMemo, useState } from "react";
import { Building2, Check, ChevronLeft, ChevronRight, Save, Search } from "lucide-react";
import { Button, PageHeader, SectionCard, StatusPill } from "@/components/ui";

type Tenant = { id: string; name: string; slug: string };

type RoleDef = {
  id: string;
  name: string;
  description: string;
  badge: string;
};

type PermGroup = {
  title: string;
  perms: string[];
};

const ROLE_TEMPLATES: RoleDef[] = [
  { id: "accountant", name: "Accountant", description: "Access to finance, payroll, and billing modules", badge: "System" },
  { id: "hospital_admin", name: "Hospital Administrator", description: "Full access to all modules and settings", badge: "System" },
  { id: "doctor", name: "Doctor", description: "Patient consultations, prescriptions, lab orders", badge: "System" },
  { id: "nurse", name: "Nurse", description: "Vitals, medication administration, and patient care", badge: "System" },
  { id: "receptionist", name: "Receptionist", description: "Check-in, queue, and appointment management", badge: "System" },
  { id: "lab_technician", name: "Lab Technician", description: "Lab orders, results, and quality control", badge: "System" },
  { id: "pharmacist", name: "Pharmacist", description: "Dispensing, inventory, and drug interactions", badge: "System" },
];

const PERM_GROUPS: PermGroup[] = [
  { title: "General", perms: ["Dashboard", "Calendar", "Analytics", "Settings", "Communication"] },
  { title: "Patient Information", perms: ["Patient Profiles", "Admissions", "Documents", "Discharge", "History"] },
  { title: "Clinical", perms: ["Consultations", "Prescriptions", "Lab Orders", "Vitals"] },
  { title: "Staff Management", perms: ["Staff List", "HR Management", "Leave Management", "Payroll"] },
  { title: "Examinations", perms: ["Assessments", "Results", "Exam Analytics"] },
  { title: "Finance", perms: ["Payments", "Receipts", "Insurance Claims", "Finance Setup"] },
  { title: "Facilities", perms: ["Beds", "Pharmacy", "Lab", "Hostel", "Inventory"] },
];

const DEFAULTS: Record<string, string[]> = {
  accountant: ["Dashboard", "Communication", "Payments", "Receipts", "Insurance Claims", "Finance Setup", "Payroll"],
  hospital_admin: PERM_GROUPS.flatMap(g => g.perms),
  doctor: ["Dashboard", "Calendar", "Patient Profiles", "Admissions", "Consultations", "Prescriptions", "Lab Orders", "Vitals", "History"],
  nurse: ["Dashboard", "Calendar", "Patient Profiles", "Vitals", "Beds"],
  receptionist: ["Dashboard", "Calendar", "Patient Profiles", "Admissions", "Communication"],
  lab_technician: ["Dashboard", "Lab Orders", "Results", "Exam Analytics", "Lab"],
  pharmacist: ["Dashboard", "Pharmacy", "Inventory"],
};

export default function PermissionsManagerPage() {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [activeTenant, setActiveTenant] = useState<Tenant | null>(null);
  const [search, setSearch] = useState("");
  const [perms, setPerms] = useState<Record<string, Set<string>>>({});
  const [savingRole, setSavingRole] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/tenants");
        const data = await res.json();
        setTenants(Array.isArray(data) ? data : data.tenants || []);
      } catch {}
    })();
  }, []);

  useEffect(() => {
    if (activeTenant) {
      (async () => {
        try {
          const res = await fetch(`/api/roles/permissions?tenantId=${activeTenant.id}`);
          if (res.ok) {
            const data = await res.json();
            // Merge with defaults for any missing roles
            const merged: Record<string, Set<string>> = {};
            ROLE_TEMPLATES.forEach(r => {
              merged[r.id] = new Set(data[r.id] || DEFAULTS[r.id] || []);
            });
            setPerms(merged);
          } else {
            // Fallback to defaults
            const init: Record<string, Set<string>> = {};
            ROLE_TEMPLATES.forEach(r => { init[r.id] = new Set(DEFAULTS[r.id] || []); });
            setPerms(init);
          }
        } catch {
          const init: Record<string, Set<string>> = {};
          ROLE_TEMPLATES.forEach(r => { init[r.id] = new Set(DEFAULTS[r.id] || []); });
          setPerms(init);
        }
      })();
    } else {
      // hydrate defaults
      const init: Record<string, Set<string>> = {};
      ROLE_TEMPLATES.forEach(r => { init[r.id] = new Set(DEFAULTS[r.id] || []); });
      setPerms(init);
    }
  }, [activeTenant]);

  const filteredTenants = useMemo(() => {
    if (!search.trim()) return tenants;
    const q = search.toLowerCase();
    return tenants.filter(t => t.name.toLowerCase().includes(q));
  }, [tenants, search]);

  const togglePerm = (roleId: string, perm: string) => {
    setPerms(p => {
      const next = { ...p };
      const s = new Set(next[roleId] || []);
      if (s.has(perm)) s.delete(perm); else s.add(perm);
      next[roleId] = s;
      return next;
    });
  };

  const toggleAll = (roleId: string) => {
    setPerms(p => {
      const next = { ...p };
      const all = PERM_GROUPS.flatMap(g => g.perms);
      const cur = new Set(next[roleId] || []);
      next[roleId] = cur.size === all.length ? new Set() : new Set(all);
      return next;
    });
  };

  const save = async (roleId: string) => {
    if (!activeTenant) return;
    setSavingRole(roleId);
    try {
      const permsToSave: Record<string, string[]> = {};
      Object.entries(perms).forEach(([id, set]) => {
        permsToSave[id] = Array.from(set);
      });

      await fetch("/api/roles/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantId: activeTenant.id,
          permissions: permsToSave
        })
      });
    } catch (error) {
      console.error("Failed to save permissions:", error);
    } finally {
      setSavingRole(null);
    }
  };

  const saveAllTenants = async () => {
    setSavingAll(true);
    try {
      const permsToSave: Record<string, string[]> = {};
      Object.entries(perms).forEach(([id, set]) => {
        permsToSave[id] = Array.from(set);
      });
      const response = await fetch("/api/roles/permissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applyToAllTenants: true, permissions: permsToSave }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data?.error || "Failed to apply permissions");
      alert(`Permissions applied to ${data.appliedTenants || 0} tenant dashboard(s).`);
    } catch (error: any) {
      alert(error?.message || "Failed to apply permissions to all tenants");
    } finally {
      setSavingAll(false);
    }
  };

  // Tenant picker
  if (!activeTenant) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="ADMINISTRATION / ACCESS CONTROL"
          title="Permissions Manager"
          subtitle="Select a tenant to customize role permissions."
          className="mb-0"
        />
        <SectionCard title="Workspaces" description="Choose a workspace to edit its role matrix" flush>
          <div className="border-b border-border p-5">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search tenants..."
                className="h-11 w-full rounded-lg border border-border bg-card pl-10 pr-3 text-sm text-foreground shadow-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
              />
            </div>
          </div>
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            {filteredTenants.map(t => (
              <button
                key={t.id}
                onClick={() => setActiveTenant(t)}
                className="flex items-center gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-sm transition-all hover:border-primary/40 hover:bg-primary-soft/30"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-soft-foreground">
                  <Building2 className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-medium text-foreground">{t.name}</span>
                  <span className="block truncate font-mono text-xs text-muted-foreground">{t.slug}</span>
                </span>
                <ChevronRight className="ml-auto size-4 shrink-0 text-muted-foreground" />
              </button>
            ))}
            {filteredTenants.length === 0 && (
              <p className="col-span-full py-12 text-center text-sm text-muted-foreground">No tenants found.</p>
            )}
          </div>
        </SectionCard>
      </div>
    );
  }

  // Permissions editor
  return (
    <div className="flex flex-col gap-6">
      <div>
        <Button variant="ghost" onClick={() => setActiveTenant(null)} className="-ml-2 text-muted-foreground">
          <ChevronLeft className="size-4" /> Back to tenants
        </Button>
        <nav aria-label="Breadcrumb" className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
          <span>Admin</span>
          <ChevronRight className="size-3" />
          <span>Tenants</span>
          <ChevronRight className="size-3" />
          <span className="text-foreground">{activeTenant.name}</span>
          <ChevronRight className="size-3" />
          <span className="text-foreground">Permissions</span>
        </nav>
      </div>

      <PageHeader
        eyebrow="ADMINISTRATION / ACCESS CONTROL"
        title="Permissions Manager"
        subtitle="Customize which pages each role can access in this tenant."
        className="mb-0"
        actions={
          <Button variant="outline" onClick={saveAllTenants} disabled={savingAll}>
            {savingAll ? "Applying..." : "Apply Current Matrix To All Tenants"}
          </Button>
        }
      />

      <div className="flex flex-col gap-5">
        {ROLE_TEMPLATES.map(role => {
          const selected = perms[role.id] || new Set<string>();
          const all = PERM_GROUPS.flatMap(g => g.perms);
          const allSelected = selected.size === all.length;
          return (
            <SectionCard
              key={role.id}
              title={role.name}
              description={role.description}
              leadIcon={
                <span className="flex size-8 items-center justify-center rounded-full border-2 border-primary/30 text-primary">
                  <Check className="size-4" />
                </span>
              }
              actions={
                <div className="flex flex-wrap items-center justify-end gap-3">
                  <StatusPill tone="neutral">{role.badge}</StatusPill>
                  <button
                    onClick={() => toggleAll(role.id)}
                    className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <span className={`size-4 rounded-full border ${allSelected ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/30"}`}>
                      {allSelected && <Check className="size-3 text-primary-foreground" />}
                    </span>
                    Select All
                  </button>
                  <Button size="sm" onClick={() => save(role.id)} disabled={savingRole === role.id}>
                    <Save className="size-3.5" /> {savingRole === role.id ? "Saving..." : "Save"}
                  </Button>
                </div>
              }
            >
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                {PERM_GROUPS.map(group => {
                  const groupAll = group.perms.every(p => selected.has(p));
                  return (
                    <div key={group.title} className="rounded-lg border border-border bg-muted/30 p-3">
                      <button
                        onClick={() => {
                          setPerms(p => {
                            const next = { ...p };
                            const s = new Set(next[role.id] || []);
                            if (groupAll) group.perms.forEach(x => s.delete(x));
                            else group.perms.forEach(x => s.add(x));
                            next[role.id] = s;
                            return next;
                          });
                        }}
                        className="mb-2 flex w-full items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground hover:text-foreground"
                      >
                        <span className={`size-3.5 rounded-full border ${groupAll ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/30"}`}>
                          {groupAll && <Check className="size-2.5 text-primary-foreground" />}
                        </span>
                        {group.title}
                      </button>
                      <div className="space-y-1.5">
                        {group.perms.map(p => {
                          const on = selected.has(p);
                          return (
                            <button
                              key={p}
                              onClick={() => togglePerm(role.id, p)}
                              className="flex w-full items-center gap-2 text-left text-sm text-foreground/80 hover:text-foreground"
                            >
                              <span className={`inline-flex size-3.5 shrink-0 items-center justify-center rounded-full border ${on ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/30"}`}>
                                {on && <Check className="size-2.5 text-primary-foreground" />}
                              </span>
                              {p}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          );
        })}
      </div>
    </div>
  );
}
