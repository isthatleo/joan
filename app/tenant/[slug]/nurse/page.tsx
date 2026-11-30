"use client";

import {
  Activity,
  BedDouble,
  ClipboardList,
  HeartPulse,
  Pill,
  RefreshCw,
  ShieldAlert,
  Stethoscope,
  Users,
} from "lucide-react";
import {
  RoleDashboardAlertPanel,
  RoleDashboardDistributionGrid,
  RoleDashboardFrame,
  RoleDashboardKpis,
  RoleDashboardMetricStrip,
  RoleDashboardQuickActions,
  RoleDashboardRefreshButton,
  RoleDashboardSection,
  RoleDashboardTimeline,
} from "@/components/zyraos-role-dashboard";
import { useDashboardData } from "@/hooks/use-dashboard-data";
import { useTenantPath, useTenantSlug } from "@/hooks/useTenantPath";

type NurseMetric = {
  totalPatients?: number;
  patientsOnWatchList?: number;
  medicationsDue?: number;
  vitalsAlerts?: number;
  completedTasks?: number;
  pendingTasks?: number;
  bedsOccupied?: number;
  bedsAvailable?: number;
  activeQueue?: number;
};

type CareRow = {
  id: string;
  status?: string | null;
  dueTime?: string | null;
  dueAt?: string | null;
  scheduledAt?: string | null;
  createdAt?: string | null;
  type?: string | null;
};

type NurseDashboardData = {
  metrics?: NurseMetric;
  patients?: CareRow[];
  vitalsAlerts?: CareRow[];
  medicationsDue?: CareRow[];
  tasks?: CareRow[];
  notifications?: CareRow[];
};

const EMPTY_DASHBOARD: NurseDashboardData = {
  metrics: {},
  patients: [],
  vitalsAlerts: [],
  medicationsDue: [],
  tasks: [],
  notifications: [],
};

function when(value: string | null | undefined) {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not scheduled" : date.toLocaleString([], { hour: "2-digit", minute: "2-digit" });
}

function distribution(rows: CareRow[], fallback: string) {
  const counts = rows.reduce<Record<string, number>>((acc, row) => {
    const key = row.status || fallback;
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  return Object.entries(counts)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
}

export default function NurseDashboardPage() {
  const slug = useTenantSlug();
  const tenantPath = useTenantPath();
  const state = useDashboardData<NurseDashboardData>(
    slug ? `/api/nurse/dashboard?slug=${encodeURIComponent(slug)}` : "/api/nurse/dashboard",
    { fallback: EMPTY_DASHBOARD }
  );

  const reload = state.reload;
  const metrics = state.data.metrics || {};
  const patients = state.data.patients || [];
  const vitalsAlerts = state.data.vitalsAlerts || [];
  const medicationsDue = state.data.medicationsDue || [];
  const tasks = state.data.tasks || [];
  const notifications = state.data.notifications || [];
  const isLoading = state.isLoading;

  const alerts = [
    {
      severity: (metrics.vitalsAlerts || 0) > 0 ? ("critical" as const) : ("info" as const),
      title: "Vitals Escalations",
      description: `${metrics.vitalsAlerts || 0} observation${(metrics.vitalsAlerts || 0) === 1 ? "" : "s"} outside expected range.`,
      href: tenantPath("/nurse/vitals"),
    },
    {
      severity: (metrics.medicationsDue || 0) > 0 ? ("warning" as const) : ("info" as const),
      title: "Medications Due",
      description: `${metrics.medicationsDue || 0} administration window${(metrics.medicationsDue || 0) === 1 ? "" : "s"} approaching.`,
      href: tenantPath("/nurse/medications"),
    },
    {
      severity: (metrics.pendingTasks || 0) > 0 ? ("warning" as const) : ("info" as const),
      title: "Open Care Tasks",
      description: `${metrics.pendingTasks || 0} task${(metrics.pendingTasks || 0) === 1 ? "" : "s"} awaiting completion.`,
      href: tenantPath("/nurse/care-plans"),
    },
  ];

  return (
    <RoleDashboardFrame
      roleLabel="Nurse"
      eyebrow="Nursing Operations"
      title="Care Station"
      description="Shift-level view of observations, medications, tasks and bed capacity."
      meta={[
        { label: "Scope", value: "Assigned unit" },
        { label: "Watch list", value: metrics.patientsOnWatchList || 0 },
        { label: "Active queue", value: metrics.activeQueue || 0 },
      ]}
      actions={
        <RoleDashboardRefreshButton onClick={() => void reload(true)} isRefreshing={state.isRefreshing} />
      }
      error={state.error}
    >
      <RoleDashboardKpis
        isLoading={isLoading}
        items={[
          {
            title: "Patients Under Care",
            value: metrics.totalPatients || 0,
            description: `${metrics.patientsOnWatchList || 0} on the watch list`,
            icon: Users,
          },
          {
            title: "Vitals Escalations",
            value: metrics.vitalsAlerts || 0,
            description: "Observations needing review",
            icon: HeartPulse,
          },
          {
            title: "Medications Due",
            value: metrics.medicationsDue || 0,
            description: "Upcoming administration windows",
            icon: Pill,
          },
          {
            title: "Open Care Tasks",
            value: metrics.pendingTasks || 0,
            description: `${metrics.completedTasks || 0} completed this shift`,
            icon: ClipboardList,
          },
        ]}
      />

      <RoleDashboardMetricStrip
        isLoading={isLoading}
        items={[
          { label: "Beds occupied", value: metrics.bedsOccupied || 0, hint: "Current occupancy" },
          { label: "Beds available", value: metrics.bedsAvailable || 0, hint: "Ready for assignment" },
          { label: "Active queue", value: metrics.activeQueue || 0, hint: "Unit queue entries" },
          { label: "Safety signals", value: notifications.length, hint: "Recent nursing notifications" },
        ]}
      />

      <RoleDashboardAlertPanel
        alerts={alerts}
        isLoading={isLoading}
        title="Attention Board"
        description="Items that need nursing review during this shift."
        emptyLabel="No active escalations. Current indicators are stable."
      />

      <RoleDashboardDistributionGrid
        isLoading={isLoading}
        cards={[
          {
            title: "Patient Status",
            description: "Distribution of observed patient status.",
            items: distribution(patients, "active"),
          },
          {
            title: "Care Task Status",
            description: "Task progress across the current assignment.",
            items: distribution(tasks, "pending"),
          },
        ]}
      />

      <div className="grid gap-6 xl:grid-cols-3">
        <RoleDashboardSection
          title="Medication Window"
          description="Scheduled administration windows without patient details."
          isLoading={isLoading}
        >
          <RoleDashboardTimeline
            emptyLabel="No medications due in the next two hours."
            items={medicationsDue.slice(0, 6).map((item, index) => ({
              id: item.id || `medication-${index}`,
              title: "Medication administration",
              subtitle: item.dueTime ? `Due ${item.dueTime}` : when(item.scheduledAt),
              status: item.status || "pending",
            }))}
          />
        </RoleDashboardSection>

        <RoleDashboardSection
          title="Care Tasks"
          description="Open work items with due times."
          isLoading={isLoading}
        >
          <RoleDashboardTimeline
            emptyLabel="No open care tasks right now."
            items={tasks.slice(0, 6).map((item, index) => ({
              id: item.id || `task-${index}`,
              title: "Care task",
              subtitle: when(item.dueAt),
              status: item.status || "pending",
            }))}
          />
        </RoleDashboardSection>

        <RoleDashboardSection
          title="Shift Quick Actions"
          description="Open the most used nursing workflows."
          isLoading={isLoading}
        >
          <RoleDashboardQuickActions
            actions={[
              { label: "Assigned Patients", href: tenantPath("/nurse/patients"), description: "Open the care list", icon: Users },
              { label: "Vitals", href: tenantPath("/nurse/vitals"), description: "Record observations", icon: Activity },
              { label: "Medications", href: tenantPath("/nurse/medications"), description: "Review due windows", icon: Pill },
              { label: "Care Plans", href: tenantPath("/nurse/care-plans"), description: "Open current plans", icon: ClipboardList },
              { label: "Beds", href: tenantPath("/nurse/beds"), description: "View unit capacity", icon: BedDouble },
              { label: "Queue", href: tenantPath("/nurse/queue"), description: "Open the live queue", icon: Stethoscope },
            ]}
          />
        </RoleDashboardSection>
      </div>

      <RoleDashboardSection title="Safety Signals" description="Recent notification categories.">
        <RoleDashboardDistributionGrid
          isLoading={isLoading}
          cards={[
            {
              title: "Notification Types",
              description: "Counts only; message content is not surfaced on this overview.",
              items: distribution(notifications, "notice"),
            },
            {
              title: "Observation Status",
              description: "Non-routine observations requiring follow-up.",
              items: distribution(vitalsAlerts, "warning"),
            },
          ]}
        />
      </RoleDashboardSection>

      <div className="flex items-center gap-3 rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        <span>Nursing overview data is scoped to the assigned workspace and shown without patient identifiers.</span>
        <RefreshCw className="ml-auto h-4 w-4 shrink-0" />
      </div>
    </RoleDashboardFrame>
  );
}
