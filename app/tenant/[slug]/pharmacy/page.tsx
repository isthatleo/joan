"use client";

import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Boxes,
  CheckCircle2,
  Download,
  Eye,
  Pill,
  ShieldAlert,
  Truck,
  UserRound,
  X,
  Zap,
} from "lucide-react";
import { DashboardStatusBadge } from "@/components/zyraos-dashboard";
import {
  RoleDashboardAlertPanel,
  RoleDashboardDistributionGrid,
  RoleDashboardFrame,
  RoleDashboardKpis,
  RoleDashboardMetricStrip,
  RoleDashboardQuickActions,
  RoleDashboardRefreshButton,
  RoleDashboardSection,
  RoleDashboardTable,
  RoleDashboardTimeline,
} from "@/components/zyraos-role-dashboard";
import { Button } from "@/components/ui";
import { useDashboardData } from "@/hooks/use-dashboard-data";
import { useTenantPath, useTenantSlug } from "@/hooks/useTenantPath";
import { useAuthStore } from "@/stores/auth";

type Prescription = {
  id: string;
  medication: string;
  genericName?: string;
  strength?: string;
  dosage?: string;
  frequency?: string;
  duration?: string;
  quantity?: number;
  status: string;
  priority: string;
  prescribedAt?: string;
  filledAt?: string;
  expiresAt?: string;
  pharmacy?: string;
  interactions?: unknown[];
  isEmergency?: boolean;
  medications?: Array<{
    id?: string;
    name?: string;
    route?: string;
    fulfillment?: string;
  }>;
};

type PharmacyData = {
  stats?: Record<string, number>;
  prescriptions?: Prescription[];
  inventoryAlerts?: Array<{
    id: string;
    name: string;
    stock: number;
    expiryDate?: string;
    outOfStock?: boolean;
    lowStock?: boolean;
    expiringSoon?: boolean;
  }>;
  topMedications?: Array<{ name: string; quantity: number }>;
  notifications?: Array<{ id: string; title?: string | null; type?: string | null; createdAt?: string | null }>;
  pharmacyStaff?: Array<{ id: string; fullName?: string | null; isActive?: boolean }>;
};

type PharmacyRow = {
  id: string;
  prescription: ReactNode;
  status: ReactNode;
  priority: ReactNode;
  prescribed: ReactNode;
  actions: ReactNode;
};

const EMPTY_DATA: PharmacyData = {
  stats: {},
  prescriptions: [],
  inventoryAlerts: [],
  topMedications: [],
  notifications: [],
  pharmacyStaff: [],
};

function formatDate(value?: string | null) {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not set" : date.toLocaleString();
}

function csvEscape(value: unknown) {
  const text = value == null ? "" : String(value);
  return text.includes(",") || text.includes('"') || text.includes("\n")
    ? `"${text.replace(/"/g, '""')}"`
    : text;
}

function countBy(rows: Array<{ status?: string; priority?: string }>, key: "status" | "priority") {
  const counts = rows.reduce<Record<string, number>>((acc, row) => {
    const value = (row[key] || "unknown").replace(/_/g, " ");
    acc[value] = (acc[value] || 0) + 1;
    return acc;
  }, {});
  return Object.entries(counts)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
}

export default function PharmacyAdminPage() {
  const slug = useTenantSlug();
  const tenantPath = useTenantPath();
  const { user } = useAuthStore();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [busyId, setBusyId] = useState("");
  const [selected, setSelected] = useState<Prescription | null>(null);
  const [notice, setNotice] = useState("");

  const query = new URLSearchParams({
    status: statusFilter,
    priority: priorityFilter,
    limit: "250",
  }).toString();
  const url = slug
    ? `/api/tenant/${encodeURIComponent(slug)}/pharmacy?${query}`
    : "/api/tenant/unavailable/pharmacy";
  const state = useDashboardData<PharmacyData>(url, {
    fallback: EMPTY_DATA,
    enabled: Boolean(slug),
  });

  const stats = state.data.stats || {};
  const prescriptions = state.data.prescriptions || [];
  const inventoryAlerts = state.data.inventoryAlerts || [];
  const topMedications = state.data.topMedications || [];
  const notifications = state.data.notifications || [];
  const pharmacyStaff = state.data.pharmacyStaff || [];
  const isHospitalAdmin = user?.role === "hospital_admin";
  const isPharmacist = user?.role === "pharmacist";

  const filteredPrescriptions = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return prescriptions;
    return prescriptions.filter((item) =>
      [
        item.medication,
        item.genericName,
        item.strength,
        item.status,
        item.priority,
        item.pharmacy,
      ]
        .join(" ")
        .toLowerCase()
        .includes(term)
    );
  }, [prescriptions, search]);

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setPriorityFilter("all");
  };

  const runAction = async (prescription: Prescription, action: string, extra: Record<string, string> = {}) => {
    if (!slug) return;
    if (action === "cancel" && !window.confirm("Cancel this prescription?")) return;
    setBusyId(prescription.id);
    setNotice("");
    try {
      const response = await fetch(`/api/tenant/${encodeURIComponent(slug)}/pharmacy`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prescriptionId: prescription.id, action, ...extra }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload?.error || "Pharmacy action failed");
      setNotice("Prescription updated.");
      setSelected(null);
      await state.reload();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Pharmacy action failed.");
    } finally {
      setBusyId("");
    }
  };

  const exportCsv = () => {
    const rows: string[][] = [
      [
        "Prescription ID",
        "Medication",
        "Priority",
        "Status",
        "Pharmacy",
        "Prescribed",
        "Filled",
        "Fulfillment",
      ],
      ...filteredPrescriptions.map((item) => [
        item.id,
        item.medication,
        item.priority,
        item.status,
        item.pharmacy || "Main Pharmacy",
        formatDate(item.prescribedAt),
        formatDate(item.filledAt),
        (item.medications || []).some((medication) => medication.fulfillment === "nurse_administration")
          ? "Nurse administration"
          : "Pharmacy dispensing",
      ]),
    ];
    const csv = rows.map((row) => row.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `pharmacy-operations-${slug || "workspace"}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    setNotice("Operational CSV exported without patient identifiers.");
  };

  const tableRows: PharmacyRow[] = filteredPrescriptions.map((item) => ({
    id: item.id,
    prescription: (
      <div className="min-w-0">
        <p className="truncate font-medium text-foreground">{item.medication}</p>
        <p className="mt-1 truncate text-xs text-muted-foreground">
          {[item.genericName, item.strength, item.dosage].filter(Boolean).join(" · ") || "Medication order"}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {(item.medications || []).some((medication) => medication.fulfillment === "nurse_administration")
            ? "Includes nurse-administered item(s)"
            : "Pharmacy / dispensary pickup"}
        </p>
      </div>
    ),
    status: <DashboardStatusBadge status={item.status.replace(/_/g, " ")} />,
    priority: <DashboardStatusBadge status={item.priority} />,
    prescribed: <span className="text-muted-foreground">{formatDate(item.prescribedAt)}</span>,
    actions: (
      <div className="flex justify-end gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => setSelected(item)}
        >
          <Eye className="h-3 w-3" /> View
        </Button>
        {isHospitalAdmin && !["filled", "dispensed", "cancelled"].includes(item.status) ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busyId === item.id}
            onClick={() => void runAction(item, "flag_review")}
          >
            Flag review
          </Button>
        ) : null}
        {isHospitalAdmin && !["filled", "dispensed", "cancelled"].includes(item.status) ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busyId === item.id}
            onClick={() => void runAction(item, "escalate")}
          >
            <Zap className="h-3 w-3" /> Escalate
          </Button>
        ) : null}
      </div>
    ),
  }));

  const alerts = [
    {
      severity: (stats.pending || 0) > 0 ? ("warning" as const) : ("info" as const),
      title: "Pending Review",
      description: `${stats.pending || 0} prescription${(stats.pending || 0) === 1 ? "" : "s"} awaiting pharmacy review.`,
      href: tenantPath("/pharmacy/prescriptions"),
    },
    {
      severity: (stats.criticalInteractions || 0) > 0 ? ("critical" as const) : ("info" as const),
      title: "Safety Signals",
      description: `${stats.criticalInteractions || 0} interaction or emergency flag${(stats.criticalInteractions || 0) === 1 ? "" : "s"} require attention.`,
      href: tenantPath("/pharmacy/drug-interactions"),
    },
    {
      severity: (stats.lowStock || 0) + (stats.outOfStock || 0) + (stats.expiringSoon || 0) > 0
        ? ("warning" as const)
        : ("info" as const),
      title: "Inventory Risk",
      description: `${(stats.lowStock || 0) + (stats.outOfStock || 0) + (stats.expiringSoon || 0)} stock item${(stats.lowStock || 0) + (stats.outOfStock || 0) + (stats.expiringSoon || 0) === 1 ? "" : "s"} need review.`,
      href: tenantPath("/pharmacy/inventory"),
    },
  ];

  return (
    <RoleDashboardFrame
      roleLabel={isHospitalAdmin ? "Hospital Admin" : "Pharmacist"}
      eyebrow="Pharmacy Operations"
      title={isHospitalAdmin ? "Pharmacy Operations" : "Pharmacist Dashboard"}
      description="Medication workflow, safety signals, inventory exposure and pharmacy coverage in one operational view."
      meta={[
        { label: "Scope", value: slug || "Workspace" },
        { label: "Visible orders", value: prescriptions.length },
        { label: "Inventory items", value: stats.inventoryItems || 0 },
      ]}
      actions={
        <>
          <RoleDashboardRefreshButton onClick={() => void state.reload(true)} isRefreshing={state.isRefreshing} />
          <Button variant="outline" onClick={exportCsv}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          {isHospitalAdmin ? (
            <Button asChild>
              <Link href={tenantPath("/pharmacy/analytics")}>
                <BarChart3 className="h-4 w-4" /> Analytics
              </Link>
            </Button>
          ) : null}
        </>
      }
      error={state.error || notice || (slug ? null : "No workspace context is available for this pharmacy dashboard.")}
    >
      <RoleDashboardKpis
        isLoading={state.isLoading}
        items={[
          {
            title: "Total Prescriptions",
            value: stats.totalPrescriptions || 0,
            description: `${prescriptions.length} visible in this view`,
            icon: Pill,
          },
          {
            title: "Pending Review",
            value: stats.pending || 0,
            description: "Awaiting pharmacist action",
            icon: AlertTriangle,
          },
          {
            title: "Filled Today",
            value: stats.filledToday || 0,
            description: `${stats.filled || 0} filled or dispensed overall`,
            icon: CheckCircle2,
          },
          {
            title: "Stock Risk",
            value: (stats.lowStock || 0) + (stats.outOfStock || 0),
            description: `${stats.expiringSoon || 0} expiring soon`,
            icon: Boxes,
          },
        ]}
      />

      <RoleDashboardMetricStrip
        isLoading={state.isLoading}
        items={[
          { label: "Pharmacists", value: stats.pharmacistCount || pharmacyStaff.length, hint: "Active accounts" },
          { label: "Filling", value: stats.filling || 0, hint: "Approved orders" },
          { label: "Nurse administration", value: stats.nurseAdministration || 0, hint: "Orders routed to nursing" },
          { label: "Take-home dispensing", value: stats.takeHomeDispensing || 0, hint: "Orders routed to pharmacy" },
        ]}
      />

      <RoleDashboardAlertPanel
        alerts={alerts}
        isLoading={state.isLoading}
        title="Pharmacy Alerts"
        description="Signals affecting medication turnaround and patient safety."
        emptyLabel="No active pharmacy alerts. Current indicators are clear."
      />

      <RoleDashboardSection
        title={isHospitalAdmin ? "Admin Prescription Worklist" : "Prescription Worklist"}
        description="Operational order view without patient identifiers or raw notes."
      >
        <div className="grid gap-3 xl:grid-cols-[1fr_170px_170px_auto]">
          <div className="relative">
            <span className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground">
              <SearchIcon />
            </span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search medication, strength, status..."
              className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-4 text-sm outline-none focus:border-primary/50"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2.5 text-sm"
          >
            <option value="all">All status</option>
            <option value="pending">Pending</option>
            <option value="review">Review</option>
            <option value="approved">Approved</option>
            <option value="filled">Filled</option>
            <option value="dispensed">Dispensed</option>
            <option value="on_hold">On hold</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select
            value={priorityFilter}
            onChange={(event) => setPriorityFilter(event.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2.5 text-sm"
          >
            <option value="all">All priority</option>
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="routine">Routine</option>
            <option value="urgent">Urgent</option>
            <option value="critical">Critical</option>
            <option value="stat">STAT</option>
          </select>
          <Button variant="outline" onClick={clearFilters}>Clear</Button>
        </div>
        <div className="mt-4">
          <RoleDashboardTable
            columns={[
              { key: "prescription", label: "Prescription" },
              { key: "status", label: "Status" },
              { key: "priority", label: "Priority" },
              { key: "prescribed", label: "Prescribed" },
              { key: "actions", label: "Actions", align: "right" },
            ]}
            rows={tableRows}
            isLoading={state.isLoading}
            emptyLabel="No prescriptions match the current filters."
          />
        </div>
      </RoleDashboardSection>

      <div className="grid gap-6 xl:grid-cols-3">
        <RoleDashboardSection title="Inventory Risk" description="Low stock, out-of-stock and expiry exposure.">
          <RoleDashboardTimeline
            isLoading={state.isLoading}
            emptyLabel="No inventory risks found."
            items={inventoryAlerts.slice(0, 8).map((item) => ({
              id: item.id,
              title: item.name,
              subtitle: item.expiringSoon ? `Expires ${formatDate(item.expiryDate)}` : "Stock below threshold",
              value: `${item.stock} left`,
              status: item.outOfStock ? "critical" : item.expiringSoon ? "warning" : "low",
              href: tenantPath("/pharmacy/inventory"),
            }))}
          />
        </RoleDashboardSection>

        <RoleDashboardSection title="Top Medications" description="Aggregate volume from visible prescriptions.">
          <RoleDashboardTimeline
            isLoading={state.isLoading}
            emptyLabel="No medication volume data."
            items={topMedications.slice(0, 8).map((item) => ({
              id: item.name,
              title: item.name,
              value: `${item.quantity} units`,
              status: "active",
            }))}
          />
        </RoleDashboardSection>

        <RoleDashboardSection title="Signals" description="Notification categories only; messages are not surfaced here.">
          <RoleDashboardDistributionGrid
            isLoading={state.isLoading}
            cards={[
              {
                title: "Notification Types",
                items: Object.entries(
                  notifications.reduce<Record<string, number>>((acc, item) => {
                    const key = item.type || "notice";
                    acc[key] = (acc[key] || 0) + 1;
                    return acc;
                  }, {})
                )
                  .map(([label, count]) => ({ label, count }))
                  .sort((a, b) => b.count - a.count),
              },
            ]}
          />
        </RoleDashboardSection>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <RoleDashboardSection title="Worklist Distribution" description="Order volume by status and priority.">
          <RoleDashboardDistributionGrid
            isLoading={state.isLoading}
            cards={[
              { title: "Order Status", items: countBy(prescriptions, "status") },
              { title: "Order Priority", items: countBy(prescriptions, "priority") },
            ]}
          />
        </RoleDashboardSection>

        <RoleDashboardSection title="Pharmacy Coverage" description="Active pharmacist accounts for this workspace.">
          <RoleDashboardTimeline
            isLoading={state.isLoading}
            emptyLabel="No active pharmacists found."
            items={pharmacyStaff.slice(0, 8).map((member) => ({
              id: member.id,
              title: member.fullName || "Pharmacist account",
              status: member.isActive ? "active" : "inactive",
              href: isHospitalAdmin ? tenantPath("/staff-management") : undefined,
            }))}
          />
        </RoleDashboardSection>
      </div>

      <RoleDashboardSection title="Pharmacy Shortcuts" description="Operational modules for medication workflow.">
        <RoleDashboardQuickActions
          actions={[
            {
              label: "Prescription Registry",
              href: tenantPath("/pharmacy/prescriptions"),
              description: "Review prescription queues and pharmacist workload",
              icon: Pill,
            },
            {
              label: "Inventory",
              href: tenantPath("/pharmacy/inventory"),
              description: "Monitor stock, expiry and shortages",
              icon: Boxes,
            },
            {
              label: "Suppliers",
              href: tenantPath("/pharmacy/suppliers"),
              description: "Track replenishment readiness",
              icon: Truck,
            },
            {
              label: "Safety Review",
              href: tenantPath("/pharmacy/drug-interactions"),
              description: "Open interaction and medication safety signals",
              icon: ShieldAlert,
            },
          ]}
        />
      </RoleDashboardSection>

      <div className="flex items-center gap-3 rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
        <Bell className="h-4 w-4 shrink-0" />
        <span>Pharmacy overview data is scoped to this workspace and shown without patient identifiers or raw notes.</span>
        <UserRound className="ml-auto h-4 w-4 shrink-0" />
      </div>

      {selected ? (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4">
          <div className="mx-auto max-w-2xl rounded-2xl border border-border bg-background shadow-xl">
            <div className="flex items-start justify-between border-b border-border p-5">
              <div>
                <h2 className="text-xl font-semibold">{selected.medication}</h2>
                <p className="mt-1 text-sm text-muted-foreground">Prescription detail · no patient identifiers</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg p-2 hover:bg-muted"
                aria-label="Close prescription detail"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-5 p-5">
              <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                <div className="rounded-lg border border-border p-3">
                  <p className="text-muted-foreground">Status</p>
                  <p className="mt-1 font-semibold capitalize">{selected.status.replace(/_/g, " ")}</p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-muted-foreground">Priority</p>
                  <p className="mt-1 font-semibold capitalize">{selected.priority}</p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-muted-foreground">Pharmacy</p>
                  <p className="mt-1 font-semibold">{selected.pharmacy || "Main Pharmacy"}</p>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <p className="text-muted-foreground">Prescribed</p>
                  <p className="mt-1 font-semibold">{formatDate(selected.prescribedAt)}</p>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-muted/20 p-4">
                <p className="font-semibold">Fulfillment routing</p>
                <div className="mt-3 space-y-2">
                  {(selected.medications || []).length ? (
                    selected.medications?.map((medication, index) => (
                      <div
                        key={`${medication.id || medication.name || "medication"}-${index}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm"
                      >
                        <span>{medication.name || "Medication item"}</span>
                        <span className="rounded-full bg-muted px-2 py-1 text-xs font-semibold text-muted-foreground">
                          {medication.fulfillment === "nurse_administration"
                            ? "Nurse administration queue"
                            : "Pharmacy pickup / dispensary"}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-muted-foreground">No item-level routing recorded.</p>
                  )}
                </div>
              </div>

              {(selected.interactions?.length || 0) > 0 || selected.isEmergency ? (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                  <p className="font-semibold">Safety flag</p>
                  <p className="mt-1">
                    {selected.interactions?.length || 0} interaction record(s) and emergency status require pharmacist review.
                  </p>
                </div>
              ) : null}

              <div className="flex flex-wrap justify-end gap-2">
                {isPharmacist && !["filled", "dispensed", "cancelled"].includes(selected.status) ? (
                  <Button
                    variant="outline"
                    disabled={busyId === selected.id}
                    onClick={() => void runAction(selected, "flag_review")}
                  >
                    Flag review
                  </Button>
                ) : null}
                {isHospitalAdmin && !["filled", "dispensed", "cancelled"].includes(selected.status) ? (
                  <>
                    <Button
                      variant="outline"
                      disabled={busyId === selected.id}
                      onClick={() => void runAction(selected, "escalate")}
                    >
                      <Zap className="h-4 w-4" /> Escalate
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busyId === selected.id}
                      onClick={() => void runAction(selected, "cancel", { reason: "Administrative cancellation" })}
                    >
                      Cancel
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </RoleDashboardFrame>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}
