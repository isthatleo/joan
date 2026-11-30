"use client";

import { useEffect, useMemo } from "react";
import {
  Activity,
  AlertCircle,
  CalendarDays,
  DollarSign,
  FlaskConical,
  HeartPulse,
  Plus,
  Receipt,
  Stethoscope,
  Users,
} from "lucide-react";
import {
  DashboardDistributionList,
  DashboardEmptyState,
  DashboardStatusBadge,
} from "@/components/zyraos-dashboard";
import {
  RoleDashboardAlertPanel,
  RoleDashboardFrame,
  RoleDashboardKpis,
  RoleDashboardMetricStrip,
  RoleDashboardQuickActions,
  RoleDashboardRefreshButton,
  RoleDashboardSection,
  RoleDashboardTabs,
  RoleDashboardTimeline,
} from "@/components/zyraos-role-dashboard";
import { useDashboardData } from "@/hooks/use-dashboard-data";
import { useTenantPath } from "@/hooks/useTenantPath";
import { Progress } from "@/components/ui";

type Metrics = {
  totalPatients: number;
  patientsToday: number;
  patientTrendPercent?: number;
  activeAppointments: number;
  completedAppointments: number;
  appointmentTrendPercent?: number;
  totalRevenue: string;
  todayRevenue: string;
  revenueTrendPercent?: number;
  pendingInvoices: string;
  bedOccupancy: number;
  occupiedBeds?: number;
  totalBeds?: number;
  staffOnDuty: number;
  totalStaff: number;
  pendingLabTests: number;
  completedLabTests: number;
  pharmacyItems: number;
  lowStockItems: number;
  queueCount: number;
  systemUptime?: string | null;
};

type DepartmentMetric = {
  id: string;
  name: string;
  patients: number;
  utilization: number;
  status: string;
  avgWaitTime: number;
  activeQueue: number;
};

type StaffMember = {
  id: string;
  role: string;
  status: string;
};

type RecentActivity = {
  id: string;
  action: string;
  timestamp: string;
  type: "info" | "success" | "warning" | "error";
};

type DashboardAlert = {
  id: string;
  title: string;
  message: string;
  severity: string;
  type?: string;
};

const EMPTY_METRICS: Metrics = {
  totalPatients: 0,
  patientsToday: 0,
  activeAppointments: 0,
  completedAppointments: 0,
  totalRevenue: "0",
  todayRevenue: "0",
  pendingInvoices: "0",
  bedOccupancy: 0,
  staffOnDuty: 0,
  totalStaff: 0,
  pendingLabTests: 0,
  completedLabTests: 0,
  pharmacyItems: 0,
  lowStockItems: 0,
  queueCount: 0,
};

function money(value: string | number | undefined) {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? `$${parsed.toFixed(2)}` : "$0.00";
}

function trend(value: number | undefined, label: string) {
  if (!value) return undefined;
  return { value: Math.abs(value), isPositive: value > 0, label };
}

function normalizeSeverity(severity: string) {
  if (severity === "urgent" || severity === "error" || severity === "critical") return "critical" as const;
  if (severity === "warning" || severity === "degraded") return "warning" as const;
  return "info" as const;
}

function activityTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Recently" : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function HospitalAdminDashboard() {
  const tenantPath = useTenantPath();
  const metricsState = useDashboardData<Metrics>("/api/hospital-admin/metrics", {
    fallback: EMPTY_METRICS,
  });
  const departmentsState = useDashboardData<DepartmentMetric[]>("/api/hospital-admin/departments", {
    fallback: [],
  });
  const staffState = useDashboardData<StaffMember[]>("/api/hospital-admin/staff", {
    fallback: [],
  });
  const activitiesState = useDashboardData<RecentActivity[]>("/api/hospital-admin/activities", {
    fallback: [],
  });
  const alertsState = useDashboardData<DashboardAlert[]>("/api/hospital-admin/alerts", {
    fallback: [],
  });

  const reloaders = [
    metricsState.reload,
    departmentsState.reload,
    staffState.reload,
    activitiesState.reload,
    alertsState.reload,
  ];

  useEffect(() => {
    const interval = window.setInterval(() => {
      reloaders.forEach((reload) => void reload());
    }, 30000);
    return () => window.clearInterval(interval);
  }, []);

  const metrics = metricsState.data;
  const departments = departmentsState.data;
  const staff = staffState.data;
  const activities = activitiesState.data;
  const alerts = alertsState.data;
  const isLoading =
    metricsState.isLoading ||
    departmentsState.isLoading ||
    staffState.isLoading ||
    activitiesState.isLoading ||
    alertsState.isLoading;
  const error = [metricsState.error, departmentsState.error, staffState.error, activitiesState.error, alertsState.error]
    .filter(Boolean)
    .join(" ");

  const staffDistribution = useMemo(() => {
    const counts = staff.reduce<Record<string, number>>((acc, member) => {
      const key = member.role || "Staff";
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts)
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count);
  }, [staff]);

  const operationalAlerts = alerts.map((alert) => ({
    severity: normalizeSeverity(alert.severity),
    title: alert.title,
    description: alert.message,
    href: alert.type === "billing" ? tenantPath("/accounts") : undefined,
  }));

  return (
    <RoleDashboardFrame
      roleLabel="Hospital Admin"
      eyebrow="Hospital Operations"
      title="Control Tower"
      description="A single operating view of people, capacity, clinical flow and revenue across this hospital workspace."
      meta={[
        { label: "Scope", value: "This workspace" },
        { label: "System uptime", value: metrics.systemUptime || "Not reported" },
        { label: "Queue", value: metrics.queueCount },
      ]}
      actions={
        <RoleDashboardRefreshButton
          onClick={() => reloaders.forEach((reload) => void reload(true))}
          isRefreshing={metricsState.isRefreshing || alertsState.isRefreshing}
        />
      }
      error={error}
    >
      <RoleDashboardKpis
        isLoading={isLoading}
        items={[
          {
            title: "Total Patients",
            value: metrics.totalPatients,
            description: `${metrics.patientsToday} registered today`,
            icon: Users,
            trend: trend(metrics.patientTrendPercent, "vs yesterday"),
          },
          {
            title: "Today's Revenue",
            value: money(metrics.todayRevenue),
            description: `${money(metrics.totalRevenue)} all time`,
            icon: DollarSign,
            trend: trend(metrics.revenueTrendPercent, "vs yesterday"),
          },
          {
            title: "Bed Occupancy",
            value: `${metrics.bedOccupancy}%`,
            description: `${metrics.occupiedBeds ?? 0} of ${metrics.totalBeds ?? 0} beds occupied`,
            icon: HeartPulse,
          },
          {
            title: "Staff On Duty",
            value: metrics.staffOnDuty,
            description: `${metrics.totalStaff} active accounts`,
            icon: Stethoscope,
          },
        ]}
      />

      <RoleDashboardMetricStrip
        isLoading={isLoading}
        items={[
          {
            label: "Appointments",
            value: metrics.activeAppointments,
            hint: `${metrics.completedAppointments} completed today`,
          },
          {
            label: "Lab Tests",
            value: metrics.pendingLabTests,
            hint: `${metrics.completedLabTests} completed`,
          },
          {
            label: "Pending Invoices",
            value: money(metrics.pendingInvoices),
            hint: "Outstanding balance",
          },
          {
            label: "Inventory",
            value: metrics.pharmacyItems,
            hint: `${metrics.lowStockItems} low-stock items`,
          },
        ]}
      />

      <RoleDashboardAlertPanel
        alerts={operationalAlerts}
        isLoading={alertsState.isLoading}
        title="Operational Alerts"
        description="Live signals that need review in this workspace."
        emptyLabel="No operational alerts. Current indicators are healthy."
      />

      <div className="grid gap-6 xl:grid-cols-2">
        <RoleDashboardSection
          title="Department Performance"
          description="Queue load and average wait by department."
          isLoading={departmentsState.isLoading}
        >
          {departments.length ? (
            <div className="space-y-3">
              {departments.map((department) => (
                <div key={department.id} className="rounded-2xl border bg-muted/20 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{department.name}</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {department.activeQueue} waiting · {department.avgWaitTime} min average wait
                      </p>
                    </div>
                    <DashboardStatusBadge status={department.status} />
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <Progress value={Math.min(department.utilization, 100)} className="h-2" />
                    <span className="w-10 shrink-0 text-right text-xs font-medium tabular-nums text-muted-foreground">
                      {department.utilization}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <DashboardEmptyState label="No department activity recorded yet." />
          )}
        </RoleDashboardSection>

        <RoleDashboardSection
          title="Staff Coverage"
          description="Active workforce distribution by role."
          isLoading={staffState.isLoading}
          action={
            <a
              href={tenantPath("/staff-management")}
              className="text-xs font-semibold text-primary-soft-foreground hover:underline"
            >
              Manage staff
            </a>
          }
        >
          <DashboardDistributionList items={staffDistribution} />
        </RoleDashboardSection>
      </div>

      <RoleDashboardTabs
        isLoading={isLoading}
        tabs={[
          {
            value: "activity",
            label: "Recent Activity",
            title: "Recent Activity",
            description: "A read-only trail of recent workspace events.",
            content: (
              <RoleDashboardTimeline
                emptyLabel="No recent activity recorded for this workspace."
                isLoading={activitiesState.isLoading}
                items={activities.slice(0, 6).map((activity) => ({
                  id: activity.id,
                  title: activity.action,
                  subtitle: activityTime(activity.timestamp),
                  status: activity.type === "error" ? "critical" : activity.type,
                }))}
              />
            ),
          },
          {
            value: "actions",
            label: "Quick Actions",
            title: "Quick Actions",
            description: "Open the most used hospital workflows.",
            content: (
              <RoleDashboardQuickActions
                actions={[
                  {
                    label: "Register Patient",
                    href: tenantPath("/patients/register"),
                    description: "Add a patient record",
                    icon: Plus,
                  },
                  {
                    label: "Book Appointment",
                    href: tenantPath("/appointments/book"),
                    description: "Schedule a visit",
                    icon: CalendarDays,
                  },
                  {
                    label: "Billing",
                    href: tenantPath("/billing"),
                    description: "Review invoices and payments",
                    icon: Receipt,
                  },
                  {
                    label: "Lab Orders",
                    href: tenantPath("/lab-orders"),
                    description: "Open the lab order registry",
                    icon: FlaskConical,
                  },
                  {
                    label: "Queue",
                    href: tenantPath("/queue"),
                    description: "View the live patient queue",
                    icon: Activity,
                  },
                  {
                    label: "Patient Records",
                    href: tenantPath("/patients"),
                    description: "Open patient records",
                    icon: AlertCircle,
                  },
                ]}
              />
            ),
          },
        ]}
      />
    </RoleDashboardFrame>
  );
}
