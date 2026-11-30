"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FlaskConical,
  Microscope,
  Search,
  ShieldAlert,
  TestTube,
  TrendingUp,
  UserRound,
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

type LabOrder = {
  id: string;
  testName: string;
  testCode?: string;
  category: string;
  priority: string;
  status: string;
  orderedAt: string;
  dueDate?: string;
  completedAt?: string;
  labLocation: string;
  overdue: boolean;
};

type LabData = {
  stats?: Record<string, number>;
  orders?: LabOrder[];
  recentResults?: Array<{ id: string; testName: string; status?: string; flag?: string; createdAt: string }>;
  inventoryAlerts?: Array<{ id: string; name: string; stock: number; expiryDate?: string; expiringSoon?: boolean }>;
  labStaff?: Array<{ id: string; isActive: boolean }>;
  filters?: { categories?: string[]; locations?: string[] };
};

type LabRow = {
  id: string;
  order: React.ReactNode;
  status: React.ReactNode;
  priority: React.ReactNode;
  due: React.ReactNode;
  actions: React.ReactNode;
};

const EMPTY_DATA: LabData = {
  stats: {},
  orders: [],
  recentResults: [],
  inventoryAlerts: [],
  labStaff: [],
  filters: { categories: [], locations: [] },
};

function formatDate(value?: string) {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not set" : date.toLocaleString();
}

function csvEscape(value: unknown) {
  const text = value == null ? "" : String(value);
  return text.includes(",") || text.includes('"') || text.includes("\n") ? `"${text.replace(/"/g, '""')}"` : text;
}

function countBy(rows: Array<{ status?: string; priority?: string }>, key: "status" | "priority") {
  const counts = rows.reduce<Record<string, number>>((acc, row) => {
    const value = row[key] || "unknown";
    acc[value] = (acc[value] || 0) + 1;
    return acc;
  }, {});
  return Object.entries(counts)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
}

export default function LabPage() {
  const slug = useTenantSlug();
  const tenantPath = useTenantPath();
  const { user } = useAuthStore();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [busyOrderId, setBusyOrderId] = useState("");
  const [notice, setNotice] = useState("");

  const query = new URLSearchParams({
    status: statusFilter,
    priority: priorityFilter,
    category: categoryFilter,
    limit: "200",
  }).toString();
  const url = slug ? `/api/tenant/${encodeURIComponent(slug)}/lab?${query}` : "/api/tenant/unavailable/lab";
  const state = useDashboardData<LabData>(url, { fallback: EMPTY_DATA, enabled: Boolean(slug) });

  const stats = state.data.stats || {};
  const orders = state.data.orders || [];
  const recentResults = state.data.recentResults || [];
  const inventoryAlerts = state.data.inventoryAlerts || [];
  const labStaff = state.data.labStaff || [];
  const isHospitalAdmin = user?.role === "hospital_admin";

  const filteredOrders = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return orders;
    return orders.filter((order) =>
      [order.testName, order.testCode, order.category, order.priority, order.status, order.labLocation]
        .join(" ")
        .toLowerCase()
        .includes(term)
    );
  }, [orders, search]);

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setPriorityFilter("all");
    setCategoryFilter("all");
  };

  const runAction = async (order: LabOrder, action: string) => {
    if (!slug) return;
    if (action === "cancel" && !window.confirm("Cancel this lab order?")) return;
    setBusyOrderId(order.id);
    setNotice("");
    try {
      const response = await fetch(`/api/tenant/${encodeURIComponent(slug)}/lab`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, action }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload?.error || "Lab order action failed");
      setNotice("Lab order updated.");
      await state.reload();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Lab order action failed.");
    } finally {
      setBusyOrderId("");
    }
  };

  const exportCsv = () => {
    const rows = [
      ["Order ID", "Test", "Category", "Priority", "Status", "Location", "Ordered", "Due", "Completed", "Result"],
      ...filteredOrders.map((order) => [
        order.id,
        order.testName,
        order.category,
        order.priority,
        order.status,
        order.labLocation,
        formatDate(order.orderedAt),
        formatDate(order.dueDate),
        formatDate(order.completedAt),
        "Available on detail view",
      ]),
    ];
    const csv = rows.map((row) => row.map(csvEscape).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `lab-operations-${slug || "workspace"}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    setNotice("Operational CSV exported without patient identifiers.");
  };

  const tableRows: LabRow[] = filteredOrders.map((order) => ({
    id: order.id,
    order: (
      <div className="min-w-0">
        <p className="truncate font-medium text-foreground">{order.testName}</p>
        <p className="mt-1 truncate text-xs text-muted-foreground">
          {order.testCode || "No code"} · {order.category} · {order.labLocation}
        </p>
      </div>
    ),
    status: <DashboardStatusBadge status={order.status.replace(/-/g, " ")} />,
    priority: <DashboardStatusBadge status={order.priority} />,
    due: (
      <p className={order.overdue ? "font-medium text-red-600" : "text-muted-foreground"}>
        {formatDate(order.dueDate)}
      </p>
    ),
    actions: (
      <div className="flex justify-end gap-2">
        <Link
          href={tenantPath(`/lab/lab-orders/${order.id}`)}
          className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold hover:bg-muted"
        >
          <Eye className="h-3 w-3" /> View
        </Link>
        {isHospitalAdmin && !["completed", "cancelled"].includes(order.status) ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busyOrderId === order.id}
            onClick={() => void runAction(order, "escalate")}
          >
            <Zap className="h-3 w-3" /> Escalate
          </Button>
        ) : null}
      </div>
    ),
  }));

  const alerts = [
    {
      severity: (stats.overdue || 0) > 0 ? ("critical" as const) : ("info" as const),
      title: "Overdue Orders",
      description: `${stats.overdue || 0} order${(stats.overdue || 0) === 1 ? "" : "s"} past the due window.`,
      href: tenantPath("/lab/lab-orders"),
    },
    {
      severity: (stats.critical || 0) > 0 ? ("critical" as const) : ("info" as const),
      title: "Critical Results",
      description: `${stats.critical || 0} result${(stats.critical || 0) === 1 ? "" : "s"} flagged for immediate review.`,
      href: tenantPath("/lab/lab-results"),
    },
    {
      severity: (stats.lowStock || 0) + (stats.expiringSoon || 0) > 0 ? ("warning" as const) : ("info" as const),
      title: "Inventory Risk",
      description: `${(stats.lowStock || 0) + (stats.expiringSoon || 0)} supply item${(stats.lowStock || 0) + (stats.expiringSoon || 0) === 1 ? "" : "s"} need review.`,
      href: tenantPath("/lab/lab-inventory"),
    },
  ];

  return (
    <RoleDashboardFrame
      roleLabel={isHospitalAdmin ? "Hospital Admin" : "Lab Technician"}
      eyebrow="Laboratory Operations"
      title={isHospitalAdmin ? "Lab Operations" : "Lab Technician Dashboard"}
      description="Manage order flow, result turnaround, inventory risk and laboratory coverage."
      meta={[
        { label: "Scope", value: slug || "Workspace" },
        { label: "Visible orders", value: orders.length },
        { label: "Worklist pressure", value: stats.worklistPressure || 0 },
      ]}
      actions={
        <>
          <RoleDashboardRefreshButton onClick={() => void state.reload(true)} isRefreshing={state.isRefreshing} />
          <Button variant="outline" onClick={exportCsv}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
          {isHospitalAdmin ? (
            <Button asChild>
              <Link href={tenantPath("/lab/lab-analytics")}>
                <BarChart3 className="h-4 w-4" /> Analytics
              </Link>
            </Button>
          ) : null}
        </>
      }
      error={state.error || notice || (slug ? null : "No workspace context is available for this lab dashboard.")}
    >
      <RoleDashboardKpis
        isLoading={state.isLoading}
        items={[
          { title: "Total Orders", value: stats.totalOrders || 0, description: `${orders.length} visible on worklist`, icon: TestTube },
          { title: "Pending Work", value: (stats.pending || 0) + (stats.inProgress || 0) + (stats.collected || 0), description: "Awaiting processing or result", icon: Clock },
          { title: "Completed Today", value: stats.completedToday || 0, description: `${stats.completionRate || 0}% completion rate`, icon: CheckCircle2 },
          { title: "Overdue", value: stats.overdue || 0, description: `${stats.critical || 0} critical results`, icon: ShieldAlert },
        ]}
      />

      <RoleDashboardMetricStrip
        isLoading={state.isLoading}
        items={[
          { label: "Lab staff", value: stats.labStaff || labStaff.length, hint: "Active technician accounts" },
          { label: "Avg turnaround", value: `${stats.averageTurnaround || 0}h`, hint: "Reported average" },
          { label: "Low stock", value: stats.lowStock || 0, hint: "Inventory items" },
          { label: "Expiring soon", value: stats.expiringSoon || 0, hint: "Inventory items" },
        ]}
      />

      <RoleDashboardAlertPanel alerts={alerts} isLoading={state.isLoading} title="Lab Alerts" description="Signals that affect turnaround and quality." />

      <RoleDashboardSection
        title={isHospitalAdmin ? "Admin Lab Worklist" : "Lab Worklist"}
        description="Operational order view without patient identifiers."
      >
        <div className="grid gap-3 xl:grid-cols-[1fr_170px_170px_170px_auto]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search test, code, category, status..."
              className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-4 text-sm outline-none focus:border-primary/50"
            />
          </div>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="rounded-lg border border-border bg-background px-3 py-2.5 text-sm">
            <option value="all">All status</option>
            <option value="pending">Pending</option>
            <option value="in-progress">In progress</option>
            <option value="collected">Collected</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)} className="rounded-lg border border-border bg-background px-3 py-2.5 text-sm">
            <option value="all">All priority</option>
            <option value="routine">Routine</option>
            <option value="urgent">Urgent</option>
            <option value="critical">Critical</option>
            <option value="stat">STAT</option>
          </select>
          <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="rounded-lg border border-border bg-background px-3 py-2.5 text-sm">
            <option value="all">All categories</option>
            {(state.data.filters?.categories || []).map((category) => (
              <option key={category} value={category.toLowerCase()}>{category}</option>
            ))}
          </select>
          <Button variant="outline" onClick={clearFilters}>Clear</Button>
        </div>
        <div className="mt-4">
          <RoleDashboardTable
            columns={[
              { key: "order", label: "Order" },
              { key: "status", label: "Status" },
              { key: "priority", label: "Priority" },
              { key: "due", label: "Due" },
              { key: "actions", label: "Actions", align: "right" },
            ]}
            rows={tableRows}
            isLoading={state.isLoading}
            emptyLabel="No lab orders match the current filters."
          />
        </div>
      </RoleDashboardSection>

      <div className="grid gap-6 xl:grid-cols-2">
        <RoleDashboardSection title="Recent Results" description="Published findings without raw summaries or attachments.">
          <RoleDashboardTimeline
            isLoading={state.isLoading}
            emptyLabel="No results available."
            items={recentResults.slice(0, 8).map((result) => ({
              id: result.id,
              title: result.testName,
              subtitle: `Recorded ${formatDate(result.createdAt)}`,
              status: result.flag || result.status || "available",
              href: tenantPath("/lab/lab-results"),
            }))}
          />
        </RoleDashboardSection>

        <RoleDashboardSection title="Inventory Risk" description="Low stock and expiring laboratory supplies.">
          <RoleDashboardTimeline
            isLoading={state.isLoading}
            emptyLabel="No inventory risks found."
            items={inventoryAlerts.slice(0, 8).map((item) => ({
              id: item.id,
              title: item.name,
              subtitle: item.expiringSoon ? `Expires ${formatDate(item.expiryDate)}` : "Stock below threshold",
              value: `${item.stock} left`,
              status: item.expiringSoon ? "warning" : "low",
              href: tenantPath("/lab/lab-inventory"),
            }))}
          />
        </RoleDashboardSection>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <RoleDashboardSection title="Worklist Distribution" description="Order volume by status and priority.">
          <RoleDashboardDistributionGrid
            isLoading={state.isLoading}
            cards={[
              { title: "Order Status", items: countBy(orders, "status") },
              { title: "Order Priority", items: countBy(orders, "priority") },
            ]}
          />
        </RoleDashboardSection>

        <RoleDashboardSection title="Lab Staff Coverage" description="Coverage counts for this workspace.">
          <RoleDashboardDistributionGrid
            isLoading={state.isLoading}
            cards={[
              {
                title: "Active Technicians",
                items: [{ label: "Active", count: labStaff.filter((member) => member.isActive).length }],
              },
              {
                title: "Worklist Pressure",
                items: [
                  { label: "Pending", count: stats.pending || 0 },
                  { label: "In progress", count: stats.inProgress || 0 },
                  { label: "Collected", count: stats.collected || 0 },
                ],
              },
            ]}
          />
        </RoleDashboardSection>
      </div>

      <RoleDashboardSection title="Lab Shortcuts" description="Operational modules for laboratory staff.">
        <RoleDashboardQuickActions
          actions={[
            { label: "Lab Order Registry", href: tenantPath("/lab/lab-orders"), description: "Review all orders and workflow detail", icon: FlaskConical },
            { label: "Quality Control", href: tenantPath("/lab/lab-qc"), description: "Monitor QC activity and exceptions", icon: Microscope },
            { label: "Performance", href: tenantPath("/lab/performance"), description: "Track throughput and turnaround", icon: TrendingUp },
            { label: "Inventory", href: tenantPath("/lab/lab-inventory"), description: "Open stock and expiry controls", icon: ShieldAlert },
            { label: "Lab Staff", href: tenantPath("/staff-management"), description: "Manage assigned staff", icon: UserRound },
          ]}
        />
      </RoleDashboardSection>
    </RoleDashboardFrame>
  );
}
