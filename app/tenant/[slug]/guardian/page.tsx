"use client";

import { useEffect } from "react";
import {
  Baby,
  Bell,
  CalendarDays,
  FileText,
  HeartPulse,
  Microscope,
  ShieldCheck,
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
  RoleDashboardTabs,
  RoleDashboardTimeline,
} from "@/components/zyraos-role-dashboard";
import { ProfileModeToggle } from "@/components/ProfileModeToggle";
import { useDashboardData } from "@/hooks/use-dashboard-data";
import { useTenantPath, useTenantSlug } from "@/hooks/useTenantPath";

type GuardianDashboardData = {
  metrics?: {
    totalChildren?: number;
    activeChildren?: number;
    upcomingAppointments?: number;
    completedAppointments?: number;
    pendingVaccinations?: number;
    completedVaccinations?: number;
    unreadAlerts?: number;
    healthRecordsCount?: number;
    averageHealthScore?: number;
    recentActivityCount?: number;
  };
  children?: Array<{
    id: string;
    healthStatus?: string;
    vaccinationStatus?: string;
    lastVisit?: string | null;
    nextAppointment?: string | null;
  }>;
  upcomingAppointments?: Array<{
    id: string;
    scheduledAt?: string | null;
    status?: string;
  }>;
  recentActivities?: Array<{
    id: string;
    type?: string;
    title?: string;
    timestamp?: string | null;
  }>;
  alerts?: Array<{
    id: string;
    type?: string;
    title?: string;
    read?: boolean;
  }>;
  currency?: string;
  hasPatientRole?: boolean;
};

const EMPTY_DATA: GuardianDashboardData = {
  metrics: {},
  children: [],
  upcomingAppointments: [],
  recentActivities: [],
  alerts: [],
};

function when(value?: string | null) {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not scheduled" : date.toLocaleString();
}

function healthCounts(children: GuardianDashboardData["children"]) {
  const counts = (children || []).reduce<Record<string, number>>((acc, child) => {
    const key = child.healthStatus || "unknown";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  return Object.entries(counts)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
}

export default function GuardianDashboardPage() {
  const slug = useTenantSlug();
  const tenantPath = useTenantPath();
  const enabled = Boolean(slug);
  const url = slug
    ? `/api/tenant/${encodeURIComponent(slug)}/guardian/dashboard`
    : "";
  const state = useDashboardData<GuardianDashboardData>(url, {
    fallback: EMPTY_DATA,
    enabled,
  });

  const reload = state.reload;
  useEffect(() => {
    const interval = window.setInterval(() => void reload(false), 25000);
    return () => window.clearInterval(interval);
  }, []);

  const data = state.data;
  const metrics = data.metrics || {};
  const children = data.children || [];
  const appointments = data.upcomingAppointments || [];
  const activities = data.recentActivities || [];
  const alerts = data.alerts || [];
  const unread = alerts.filter((alert) => !alert.read).length;

  const alertItems = alerts.slice(0, 3).map((alert) => ({
    severity: alert.read ? ("info" as const) : ("warning" as const),
    title: alert.type === "appointment" ? "Appointment Notice" : alert.type === "health" ? "Health Record Notice" : "Family Notice",
    description: alert.read ? "Notice has been reviewed." : "A new family notice is waiting for review.",
    href: tenantPath("/guardian/alerts"),
  }));

  return (
    <RoleDashboardFrame
      roleLabel="Guardian"
      eyebrow="Family Health"
      title="Family Health Overview"
      description="Linked profiles, appointments, records and notices without child identifiers."
      meta={[
        { label: "Scope", value: slug || "Workspace" },
        { label: "Linked profiles", value: children.length },
        { label: "Unread notices", value: unread },
      ]}
      actions={
        <RoleDashboardRefreshButton
          onClick={() => void reload(true)}
          isRefreshing={state.isRefreshing}
        />
      }
      error={state.error || (enabled ? null : "No workspace context is available for this guardian dashboard.")}
    >
      <ProfileModeToggle
        currentMode="guardian"
        hasPatientRole={Boolean(data.hasPatientRole)}
        hasGuardianRole
      />

      <RoleDashboardKpis
        isLoading={state.isLoading}
        items={[
          {
            title: "Linked Profiles",
            value: metrics.totalChildren || children.length,
            description: `${metrics.activeChildren || 0} active profiles`,
            icon: Users,
          },
          {
            title: "Upcoming Appointments",
            value: metrics.upcomingAppointments || appointments.length,
            description: "Scheduled family visits",
            icon: CalendarDays,
          },
          {
            title: "Unread Alerts",
            value: unread,
            description: `${alerts.length} total notices`,
            icon: Bell,
          },
          {
            title: "Health Records",
            value: metrics.healthRecordsCount || 0,
            description: "Records available to review",
            icon: FileText,
          },
        ]}
      />

      <RoleDashboardMetricStrip
        isLoading={state.isLoading}
        items={[
          { label: "Completed visits", value: metrics.completedAppointments || 0, hint: "Recorded appointments" },
          { label: "Vaccinations due", value: metrics.pendingVaccinations || 0, hint: "Follow-up items" },
          { label: "Health score", value: `${metrics.averageHealthScore || 0}%`, hint: "Aggregate profile score" },
          { label: "Recent activity", value: metrics.recentActivityCount || activities.length, hint: "Recorded events" },
        ]}
      />

      <RoleDashboardAlertPanel
        alerts={alertItems}
        isLoading={state.isLoading}
        title="Family Notices"
        description="Notice categories only; identifiers and message content are not shown here."
        emptyLabel="No family notices at this time."
      />

      <RoleDashboardTabs
        isLoading={state.isLoading}
        tabs={[
          {
            value: "profiles",
            label: "Profiles",
            title: "Linked Profiles",
            description: "Profile status and appointment readiness without names or ages.",
            content: (
              <div className="grid gap-3 sm:grid-cols-2">
                {children.length ? (
                  children.slice(0, 8).map((child, index) => (
                    <div key={child.id} className="rounded-2xl border bg-muted/20 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium">Child profile {String(index + 1).padStart(2, "0")}</p>
                          <p className="mt-1 text-sm text-muted-foreground">
                            {child.vaccinationStatus ? "Vaccination status recorded" : "Vaccination status pending"}
                          </p>
                        </div>
                        <DashboardStatusBadge status={child.healthStatus || "pending"} />
                      </div>
                      <p className="mt-3 text-xs text-muted-foreground">
                        Last visit {when(child.lastVisit)} · Next visit {when(child.nextAppointment)}
                      </p>
                    </div>
                  ))
                ) : (
                  <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground sm:col-span-2">
                    No linked profiles available.
                  </p>
                )}
              </div>
            ),
          },
          {
            value: "appointments",
            label: "Appointments",
            title: "Upcoming Appointments",
            description: "Timing and status only.",
            content: (
              <RoleDashboardTimeline
                isLoading={state.isLoading}
                emptyLabel="No upcoming appointments."
                items={appointments.slice(0, 8).map((item) => ({
                  id: item.id,
                  title: "Family appointment",
                  subtitle: when(item.scheduledAt),
                  status: item.status || "scheduled",
                  href: tenantPath("/guardian/appointments"),
                }))}
              />
            ),
          },
          {
            value: "activity",
            label: "Activity",
            title: "Recent Activity",
            description: "Activity categories without child identifiers or descriptions.",
            content: (
              <RoleDashboardTimeline
                isLoading={state.isLoading}
                emptyLabel="No recent activity."
                items={activities.slice(0, 8).map((item) => ({
                  id: item.id,
                  title: item.title || "Health record update",
                  subtitle: `Recorded ${when(item.timestamp)}`,
                  status: item.type || "recorded",
                  href: tenantPath("/guardian/records"),
                }))}
              />
            ),
          },
        ]}
      />

      <RoleDashboardDistributionGrid
        isLoading={state.isLoading}
        cards={[
          {
            title: "Health Status Mix",
            description: "Aggregate status across linked profiles.",
            items: healthCounts(children),
          },
          {
            title: "Notice Status",
            description: "Read and unread family notices.",
            items: [
              { label: "Unread", count: unread },
              { label: "Read", count: Math.max(alerts.length - unread, 0) },
            ],
          },
        ]}
      />

      <RoleDashboardSection title="Quick Actions" description="Family portal workflows.">
        <RoleDashboardQuickActions
          actions={[
            { label: "Family Profiles", href: tenantPath("/guardian/family"), description: "Open linked profiles", icon: Users },
            { label: "Book Appointment", href: tenantPath("/guardian/book"), description: "Request a family visit", icon: CalendarDays },
            { label: "Health Records", href: tenantPath("/guardian/records"), description: "Review available records", icon: FileText },
            { label: "Lab Results", href: tenantPath("/guardian/lab-results"), description: "Open result summaries", icon: Microscope },
            { label: "Notices", href: tenantPath("/guardian/alerts"), description: "Review family alerts", icon: Bell },
          ]}
        />
      </RoleDashboardSection>

      <div className="flex items-center gap-3 rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        <span>Guardian overview data is scoped to linked profiles and shown without child identifiers.</span>
        <Baby className="ml-auto h-4 w-4 shrink-0" />
      </div>
    </RoleDashboardFrame>
  );
}
