"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Phone,
  UserCheck,
  UserPlus,
  Users,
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
  RoleDashboardTabs,
  RoleDashboardTimeline,
} from "@/components/zyraos-role-dashboard";
import { Button } from "@/components/ui";
import { useDashboardData } from "@/hooks/use-dashboard-data";
import { useTenantPath, useTenantSlug } from "@/hooks/useTenantPath";

type DashboardMetrics = {
  totalPatientsToday?: number;
  checkedInToday?: number;
  waitingInQueue?: number;
  completedAppointments?: number;
  emergencyAlerts?: number;
  newRegistrations?: number;
  averageWaitTime?: number;
  satisfactionScore?: number;
  upcomingAppointments?: number;
  noShowsToday?: number;
};

type AppointmentRow = {
  id: string;
  patientId?: string | null;
  doctorName?: string | null;
  department?: string | null;
  scheduledAt?: string | null;
  time?: string;
  status?: string;
  type?: string;
};

type QueueRow = {
  id: string;
  patientId?: string | null;
  priority?: string;
  actualWaitTime?: string;
  estimatedWaitTime?: string;
  status?: string;
  queueNumber?: string | null;
  position?: number;
  appointmentType?: string;
  department?: string;
};

type AlertRow = {
  id: string;
  type?: string;
  title?: string;
  message?: string;
  priority?: string;
};

type AppointmentTableRow = {
  id: string;
  slot: ReactNode;
  department: ReactNode;
  status: ReactNode;
  actions: ReactNode;
};

function countBy<T extends { status?: string; priority?: string }>(rows: T[], key: "status" | "priority") {
  const counts = rows.reduce<Record<string, number>>((acc, row) => {
    const value = (row[key] || "unknown").replace(/_/g, " ");
    acc[value] = (acc[value] || 0) + 1;
    return acc;
  }, {});
  return Object.entries(counts)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
}

export default function ReceptionistDashboardPage() {
  const slug = useTenantSlug();
  const tenantPath = useTenantPath();
  const enabled = Boolean(slug);
  const base = slug ? `/api/tenant/${encodeURIComponent(slug)}/receptionist` : "";
  const [notice, setNotice] = useState("");

  const metricsState = useDashboardData<DashboardMetrics>(base ? `${base}/metrics` : "", {
    fallback: {},
    enabled,
  });
  const appointmentsState = useDashboardData<AppointmentRow[]>(base ? `${base}/appointments?today=true` : "", {
    fallback: [],
    enabled,
  });
  const queueState = useDashboardData<QueueRow[]>(base ? `${base}/queue` : "", {
    fallback: [],
    enabled,
  });
  const alertsState = useDashboardData<AlertRow[]>(base ? `${base}/alerts` : "", {
    fallback: [],
    enabled,
  });

  const reloadAll = async (refresh = false) => {
    setNotice("");
    await Promise.all([
      metricsState.reload(refresh),
      appointmentsState.reload(refresh),
      queueState.reload(refresh),
      alertsState.reload(refresh),
    ]);
  };

  useEffect(() => {
    const interval = window.setInterval(() => void reloadAll(false), 30000);
    return () => window.clearInterval(interval);
  }, []);

  const metrics = metricsState.data || {};
  const appointments = appointmentsState.data || [];
  const queue = queueState.data || [];
  const alerts = alertsState.data || [];
  const activeQueue = queue.filter((item) => item.status !== "completed" && item.status !== "cancelled");
  const error = [metricsState.error, appointmentsState.error, queueState.error, alertsState.error]
    .filter(Boolean)
    .join(" ");
  const isLoading = metricsState.isLoading || appointmentsState.isLoading || queueState.isLoading;

  const runAction = async (url: string, body?: Record<string, string>) => {
    if (!slug) return;
    try {
      const response = await fetch(url, {
        method: "POST",
        credentials: "include",
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!response.ok) throw new Error("Front desk action failed");
      await reloadAll(true);
    } catch {
      setNotice("Front desk action failed. Please try again.");
    }
  };

  const tableRows: AppointmentTableRow[] = appointments.map((appointment) => ({
    id: appointment.id,
    slot: (
      <div>
        <p className="font-medium text-foreground">{appointment.time || "Time pending"}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {appointment.scheduledAt ? new Date(appointment.scheduledAt).toLocaleDateString() : "Today"}
        </p>
      </div>
    ),
    department: (
      <div>
        <p className="text-foreground">{appointment.department || "General practice"}</p>
        <p className="mt-1 text-xs text-muted-foreground">{appointment.type || "Consultation"}</p>
      </div>
    ),
    status: <DashboardStatusBadge status={(appointment.status || "scheduled").replace(/_/g, " ")} />,
    actions: (
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" asChild>
          <Link href={tenantPath("/appointments")}>View</Link>
        </Button>
        {appointment.status === "scheduled" ? (
          <Button
            size="sm"
            disabled={!appointment.patientId}
            onClick={() =>
              void runAction(`/api/tenant/${encodeURIComponent(slug || "")}/receptionist/check-in`, {
                patientId: appointment.patientId || "",
                appointmentId: appointment.id,
              })
            }
          >
            <UserCheck className="h-3 w-3" /> Check In
          </Button>
        ) : null}
      </div>
    ),
  }));

  const alertItems = alerts.slice(0, 3).map((item) => ({
    severity: item.priority === "high" || item.type === "emergency" ? ("critical" as const) : ("warning" as const),
    title: item.type === "emergency" ? "Emergency Alert" : item.type === "delay" ? "Queue Delay" : "Front Desk Notice",
    description:
      item.type === "emergency"
        ? "An emergency protocol is active. Open the emergency desk for details."
        : item.type === "delay"
          ? "Queue volume is elevated. Consider opening another front-desk lane."
          : "A system notice is waiting for review.",
    href: tenantPath(item.type === "emergency" ? "/emergency" : "/queue"),
  }));

  return (
    <RoleDashboardFrame
      roleLabel="Receptionist"
      eyebrow="Front Desk Operations"
      title="Reception Dashboard"
      description="Arrivals, check-ins, queue pressure and same-day throughput for this workspace."
      meta={[
        { label: "Scope", value: slug || "Workspace" },
        { label: "Active queue", value: activeQueue.length },
        { label: "Appointments today", value: appointments.length },
      ]}
      actions={
        <RoleDashboardRefreshButton
          onClick={() => void reloadAll(true)}
          isRefreshing={metricsState.isRefreshing || appointmentsState.isRefreshing}
        />
      }
      error={notice || error || (enabled ? null : "No workspace context is available for this front desk dashboard.")}
    >
      <RoleDashboardKpis
        isLoading={isLoading}
        items={[
          {
            title: "Patients Today",
            value: metrics.totalPatientsToday || 0,
            description: `${metrics.checkedInToday || 0} checked in`,
            icon: Users,
          },
          {
            title: "Queue Pressure",
            value: metrics.waitingInQueue || 0,
            description: `${metrics.averageWaitTime || 0} min average wait`,
            icon: ClipboardList,
          },
          {
            title: "Completed Visits",
            value: metrics.completedAppointments || 0,
            description: `${metrics.noShowsToday || 0} no-shows`,
            icon: CheckCircle2,
          },
          {
            title: "New Registrations",
            value: metrics.newRegistrations || 0,
            description: `${metrics.upcomingAppointments || 0} upcoming soon`,
            icon: UserPlus,
          },
        ]}
      />

      <RoleDashboardMetricStrip
        isLoading={isLoading}
        items={[
          { label: "Emergency alerts", value: metrics.emergencyAlerts || 0, hint: "Active protocols" },
          { label: "Satisfaction", value: `${metrics.satisfactionScore || 0}%`, hint: "Reported front-desk score" },
          { label: "Active queue", value: activeQueue.length, hint: "Entries not yet closed" },
          { label: "Today's schedule", value: appointments.length, hint: "Visible appointments" },
        ]}
      />

      <RoleDashboardAlertPanel
        alerts={alertItems}
        isLoading={alertsState.isLoading}
        title="Live Alerts"
        description="Front-desk signals without patient identifiers or message content."
        emptyLabel="No active front-desk alerts. Queue conditions are stable."
      />

      <RoleDashboardTabs
        isLoading={isLoading}
        tabs={[
          {
            value: "appointments",
            label: "Appointments",
            title: "Today's Appointments",
            description: "Schedule slots and check-in actions without patient identifiers.",
            content: (
              <RoleDashboardTable
                columns={[
                  { key: "slot", label: "Slot" },
                  { key: "department", label: "Department" },
                  { key: "status", label: "Status" },
                  { key: "actions", label: "Actions", align: "right" },
                ]}
                rows={tableRows}
                isLoading={appointmentsState.isLoading}
                emptyLabel="No appointments scheduled for today."
              />
            ),
          },
          {
            value: "queue",
            label: "Queue",
            title: "Active Queue",
            description: "Queue positions and wait-time pressure.",
            content: (
              <div className="space-y-3">
                {activeQueue.length ? (
                  activeQueue.slice(0, 8).map((item) => (
                    <div key={item.id} className="rounded-2xl border bg-muted/20 p-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="font-medium">
                            {item.queueNumber ? `Queue ${item.queueNumber}` : `Position ${item.position || "pending"}`}
                          </p>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {item.appointmentType || "Consultation"} · {item.department || "General practice"}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <DashboardStatusBadge status={(item.status || "waiting").replace(/_/g, " ")} />
                          <p className="mt-2 text-xs text-muted-foreground">{item.priority || "normal"} priority</p>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Clock3 className="h-3.5 w-3.5" /> Actual {item.actualWaitTime || "—"} · Est. {item.estimatedWaitTime || "—"}
                        </span>
                        {item.status === "waiting" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void runAction(`/api/tenant/${encodeURIComponent(slug || "")}/receptionist/queue/${item.id}/call`)
                            }
                          >
                            <Phone className="h-3 w-3" /> Call entry
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                    No active queue entries.
                  </p>
                )}
              </div>
            ),
          },
          {
            value: "distribution",
            label: "Distribution",
            title: "Queue & Schedule Mix",
            description: "Operational volume by status and priority.",
            content: (
              <RoleDashboardDistributionGrid
                isLoading={isLoading}
                cards={[
                  { title: "Appointment Status", items: countBy(appointments, "status") },
                  { title: "Queue Priority", items: countBy(queue, "priority") },
                ]}
              />
            ),
          },
        ]}
      />

      <RoleDashboardSection title="Quick Actions" description="Common front-desk workflows.">
        <RoleDashboardQuickActions
          actions={[
            { label: "Register Patient", href: tenantPath("/patients/register"), description: "Open patient registration", icon: UserPlus },
            { label: "Check-in Desk", href: tenantPath("/check-in"), description: "Open the check-in workflow", icon: UserCheck },
            { label: "Schedule", href: tenantPath("/appointments"), description: "View today's appointments", icon: CalendarClock },
            { label: "Queue", href: tenantPath("/queue"), description: "Open the live queue", icon: ClipboardList },
            { label: "Emergency Desk", href: tenantPath("/emergency"), description: "Review active protocols", icon: AlertOctagon },
          ]}
        />
      </RoleDashboardSection>

      <RoleDashboardSection title="Schedule Snapshot" description="Upcoming appointment timing without patient details.">
        <RoleDashboardTimeline
          isLoading={appointmentsState.isLoading}
          emptyLabel="No upcoming appointments."
          items={appointments.slice(0, 6).map((item) => ({
            id: item.id,
            title: item.time || "Time pending",
            subtitle: `${item.department || "General practice"} · ${item.type || "Consultation"}`,
            status: (item.status || "scheduled").replace(/_/g, " "),
            href: tenantPath("/appointments"),
          }))}
        />
      </RoleDashboardSection>
    </RoleDashboardFrame>
  );
}
