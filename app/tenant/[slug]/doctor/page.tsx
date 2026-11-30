"use client";

import { useEffect } from "react";
import {
  BellRing,
  CalendarDays,
  ClipboardList,
  FilePlus2,
  FlaskConical,
  History,
  Pill,
  Plus,
  Stethoscope,
  Users,
} from "lucide-react";
import { toast } from "sonner";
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

type DoctorMetrics = {
  totalPatients?: number;
  appointmentsToday?: number;
  completedToday?: number;
  activeQueue?: number;
  totalVisits?: number;
  pendingLabOrders?: number;
  recentPrescriptions?: number;
};

type VisitRow = {
  id: string;
  scheduledAt?: string | Date | null;
  status?: string;
  queueNumber?: string | number | null;
  position?: number | null;
  orderedAt?: string | Date | null;
  prescribedAt?: string | Date | null;
};

type DoctorDashboardData = {
  metrics?: DoctorMetrics;
  todayAppointments?: VisitRow[];
  queueSnapshot?: VisitRow[];
  recentLabOrders?: VisitRow[];
  recentPrescriptions?: VisitRow[];
};

type NotificationPayload = {
  notifications?: Array<{ id: string; type?: string }>;
};

const EMPTY_DASHBOARD: DoctorDashboardData = {
  metrics: {},
  todayAppointments: [],
  queueSnapshot: [],
  recentLabOrders: [],
  recentPrescriptions: [],
};

function formatWhen(value: string | Date | null | undefined) {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not scheduled";
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function normalizeStatus(status: string | undefined, fallback = "pending") {
  return status || fallback;
}

export default function DoctorDashboardPage() {
  const tenantPath = useTenantPath();
  const dashboardState = useDashboardData<DoctorDashboardData>("/api/doctor/dashboard", {
    fallback: EMPTY_DASHBOARD,
  });
  const notificationsState = useDashboardData<NotificationPayload>("/api/notifications?unreadOnly=true", {
    fallback: { notifications: [] },
    timeoutMs: 8000,
  });

  const rebuild = dashboardState.reload;
  useEffect(() => {
    const interval = window.setInterval(() => void rebuild(), 30000);
    return () => window.clearInterval(interval);
  }, [rebuild]);

  const notifications = notificationsState.data?.notifications || [];
  useEffect(() => {
    const pending = notifications.filter((item) => item.type === "lab_result_ready");
    pending.forEach((item) => {
      const storageKey = `doctor-lab-toast-${item.id}`;
      if (typeof window !== "undefined" && window.sessionStorage.getItem(storageKey)) return;
      toast.success("A lab result is ready for review.");
      if (typeof window !== "undefined") window.sessionStorage.setItem(storageKey, "1");
      fetch(`/api/notifications/${item.id}/read`, { method: "POST" })
        .then(() => void notificationsState.reload())
        .catch(() => undefined);
    });
  }, [notifications, notificationsState.reload]);

  const metrics = dashboardState.data.metrics || {};
  const appointments = dashboardState.data.todayAppointments || [];
  const queue = dashboardState.data.queueSnapshot || [];
  const labOrders = dashboardState.data.recentLabOrders || [];
  const prescriptions = dashboardState.data.recentPrescriptions || [];
  const unreadLabAlerts = notifications.filter((item) => item.type === "lab_result_ready").length;
  const scheduledToday = appointments.filter((item) => normalizeStatus(item.status) === "scheduled").length;
  const isLoading = dashboardState.isLoading;

  const alerts = [
    {
      severity: (metrics.pendingLabOrders || 0) > 0 ? ("warning" as const) : ("info" as const),
      title: "Pending Lab Reviews",
      description: `${metrics.pendingLabOrders || 0} recent order${(metrics.pendingLabOrders || 0) === 1 ? "" : "s"} awaiting closure.`,
      href: tenantPath("/doctor/lab-results"),
    },
    {
      severity: (metrics.activeQueue || 0) > 0 ? ("warning" as const) : ("info" as const),
      title: "Consultation Queue",
      description: `${metrics.activeQueue || 0} active queue entr${(metrics.activeQueue || 0) === 1 ? "y" : "ies"} assigned to you.`,
      href: tenantPath("/doctor/queue"),
    },
    {
      severity: unreadLabAlerts > 0 ? ("critical" as const) : ("info" as const),
      title: "Unread Lab Alerts",
      description: `${unreadLabAlerts} unread result notification${unreadLabAlerts === 1 ? "" : "s"}.`,
      href: tenantPath("/doctor/lab-results"),
    },
  ];

  return (
    <RoleDashboardFrame
      roleLabel="Doctor"
      eyebrow="Clinical Operations"
      title="Doctor Dashboard"
      description="Live overview of your schedule, consultation queue and clinical follow-ups."
      meta={[
        { label: "Scope", value: "Assigned patients" },
        { label: "Total visits", value: metrics.totalVisits || 0 },
        { label: "Lab alerts", value: unreadLabAlerts },
      ]}
      actions={
        <RoleDashboardRefreshButton
          onClick={() => void rebuild(true)}
          isRefreshing={dashboardState.isRefreshing}
        />
      }
      error={dashboardState.error}
    >
      <RoleDashboardKpis
        isLoading={isLoading}
        items={[
          {
            title: "Total Patients",
            value: metrics.totalPatients || 0,
            description: "Active clinical registry",
            icon: Users,
          },
          {
            title: "Appointments Today",
            value: metrics.appointmentsToday || 0,
            description: "Scheduled on your list",
            icon: CalendarDays,
          },
          {
            title: "Active Queue",
            value: metrics.activeQueue || 0,
            description: "Assigned consultation entries",
            icon: ClipboardList,
          },
          {
            title: "Pending Lab Follow-ups",
            value: metrics.pendingLabOrders || 0,
            description: "Recent orders awaiting closure",
            icon: FlaskConical,
          },
        ]}
      />

      <RoleDashboardMetricStrip
        isLoading={isLoading}
        items={[
          { label: "Scheduled", value: scheduledToday, hint: "Today's remaining visits" },
          { label: "Completed", value: metrics.completedToday || 0, hint: "Today's finished visits" },
          { label: "Total visits", value: metrics.totalVisits || 0, hint: "Recorded encounters" },
          { label: "Unread lab alerts", value: unreadLabAlerts, hint: "Result notifications" },
        ]}
      />

      <RoleDashboardAlertPanel
        alerts={alerts}
        isLoading={isLoading}
        title="Attention Queue"
        description="Clinical follow-up requiring action."
        emptyLabel="No active clinical follow-ups. Current indicators are clear."
      />

      <RoleDashboardTabs
        isLoading={isLoading}
        tabs={[
          {
            value: "appointments",
            label: "Appointments",
            title: "Today's Appointments",
            description: "Schedule view without patient identifiers.",
            content: (
              <RoleDashboardTimeline
                emptyLabel="No appointments for today."
                isLoading={isLoading}
                items={appointments.map((item, index) => ({
                  id: item.id || `appointment-${index}`,
                  title: normalizeStatus(item.status) === "completed" ? "Completed consultation" : "Scheduled consultation",
                  subtitle: formatWhen(item.scheduledAt),
                  status: normalizeStatus(item.status),
                  href: tenantPath("/doctor/appointments"),
                }))}
              />
            ),
          },
          {
            value: "queue",
            label: "Queue",
            title: "Queue Snapshot",
            description: "Assigned queue positions and status.",
            content: (
              <RoleDashboardTimeline
                emptyLabel="No active queue entries."
                isLoading={isLoading}
                items={queue.map((item, index) => ({
                  id: item.id || `queue-${index}`,
                  title: item.queueNumber ? `Queue ${item.queueNumber}` : "Assigned queue entry",
                  subtitle: item.position ? `Position ${item.position}` : "Awaiting assignment",
                  value: item.position ? `#${item.position}` : undefined,
                  status: normalizeStatus(item.status, "waiting"),
                  href: tenantPath("/doctor/queue"),
                }))}
              />
            ),
          },
          {
            value: "lab",
            label: "Lab Orders",
            title: "Recent Lab Orders",
            description: "Orders you recently opened.",
            content: (
              <RoleDashboardTimeline
                emptyLabel="No recent lab orders."
                isLoading={isLoading}
                items={labOrders.map((item, index) => ({
                  id: item.id || `lab-${index}`,
                  title: "Lab order",
                  subtitle: `Ordered ${formatWhen(item.orderedAt)}`,
                  status: normalizeStatus(item.status, "ordered"),
                  href: tenantPath("/doctor/lab-orders"),
                }))}
              />
            ),
          },
          {
            value: "prescriptions",
            label: "Prescriptions",
            title: "Recent Prescriptions",
            description: "Prescriptions you recently issued.",
            content: (
              <RoleDashboardTimeline
                emptyLabel="No recent prescriptions."
                isLoading={isLoading}
                items={prescriptions.map((item, index) => ({
                  id: item.id || `prescription-${index}`,
                  title: "Prescription issued",
                  subtitle: `Issued ${formatWhen(item.prescribedAt)}`,
                  status: "completed",
                  href: tenantPath("/doctor/prescriptions"),
                }))}
              />
            ),
          },
        ]}
      />

      <RoleDashboardSection
        title="Quick Actions"
        description="Common doctor workflows."
      >
        <RoleDashboardQuickActions
          actions={[
            { label: "New Appointment", href: tenantPath("/doctor/appointments/new"), description: "Schedule a consultation", icon: Plus },
            { label: "Add Patient", href: tenantPath("/doctor/patients/register"), description: "Open patient registration", icon: Users },
            { label: "Open Queue", href: tenantPath("/doctor/queue"), description: "View assigned queue entries", icon: ClipboardList },
            { label: "New Lab Order", href: tenantPath("/doctor/lab-orders/new"), description: "Create a lab order", icon: FilePlus2 },
            { label: "Write Prescription", href: tenantPath("/doctor/prescriptions/new"), description: "Issue a prescription", icon: Pill },
            { label: "Patient History", href: tenantPath("/doctor/analytics/my-patients"), description: "Open clinical history index", icon: History },
          ]}
        />
      </RoleDashboardSection>

      <div className="flex items-center gap-3 rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
        <Stethoscope className="h-4 w-4 shrink-0" />
        <span>Clinical data is scoped to your assigned workspace and displayed without patient identifiers on this overview.</span>
        <BellRing className="ml-auto h-4 w-4 shrink-0" />
      </div>
    </RoleDashboardFrame>
  );
}
