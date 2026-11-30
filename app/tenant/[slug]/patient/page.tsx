"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Activity,
  CalendarClock,
  CreditCard,
  HeartPulse,
  Microscope,
  Pill,
  ShieldCheck,
} from "lucide-react";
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
import { ProfileModeToggle } from "@/components/ProfileModeToggle";
import { useDashboardData } from "@/hooks/use-dashboard-data";
import { useTenantPath, useTenantSlug } from "@/hooks/useTenantPath";

type PatientDashboardData = {
  stats?: {
    upcomingAppointments?: number;
    activePrescriptions?: number;
    outstandingInvoices?: number;
    completedLabResults?: number;
  };
  latestVitals?: Array<{ id: string; recordedAt?: string | null }>;
  latestVisit?: { id: string; date?: string | null } | null;
  upcomingAppointments?: Array<{
    id: string;
    scheduledAt?: string | null;
    status?: string;
  }>;
  activePrescriptions?: Array<{
    id: string;
    status?: string | null;
    prescribedAt?: string | null;
  }>;
  recentLabResults?: Array<{
    id: string;
    status?: string | null;
    orderedAt?: string | null;
    hasResult?: boolean;
  }>;
  billing?: {
    outstandingAmount?: number;
    hasPaymentClearance?: boolean;
    openInvoices?: Array<{
      id: string;
      amountDue?: number;
      dueDate?: string | null;
      status?: string | null;
    }>;
  };
  currency?: string;
  hasGuardianRole?: boolean;
};

const EMPTY_DATA: PatientDashboardData = {
  stats: {},
  latestVitals: [],
  latestVisit: null,
  upcomingAppointments: [],
  activePrescriptions: [],
  recentLabResults: [],
  billing: { openInvoices: [] },
};

function when(value?: string | null) {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not scheduled" : date.toLocaleString();
}

export default function PatientDashboardPage() {
  const slug = useTenantSlug();
  const tenantPath = useTenantPath();
  const enabled = Boolean(slug);
  const url = slug
    ? `/api/tenant/${encodeURIComponent(slug)}/patient/dashboard`
    : "";
  const state = useDashboardData<PatientDashboardData>(url, {
    fallback: EMPTY_DATA,
    enabled,
  });

  const reload = state.reload;
  useEffect(() => {
    const interval = window.setInterval(() => void reload(false), 20000);
    return () => window.clearInterval(interval);
  }, []);

  const data = state.data;
  const stats = data.stats || {};
  const billing = data.billing || {};
  const appointments = data.upcomingAppointments || [];
  const prescriptions = data.activePrescriptions || [];
  const labResults = data.recentLabResults || [];
  const vitalRecords = data.latestVitals || [];
  const openInvoices = billing.openInvoices || [];
  const money = useMemo(
    () =>
      new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: data.currency || "USD",
        maximumFractionDigits: 2,
      }),
    [data.currency]
  );

  const alerts = [
    {
      severity: billing.hasPaymentClearance ? ("info" as const) : ("warning" as const),
      title: "Result Access",
      description: billing.hasPaymentClearance
        ? "Result downloads are currently enabled."
        : "Some result downloads require cleared payment.",
      href: tenantPath("/patient-portal/billing"),
    },
    {
      severity: (stats.upcomingAppointments || 0) > 0 ? ("info" as const) : ("info" as const),
      title: "Upcoming Visits",
      description: `${stats.upcomingAppointments || 0} appointment${(stats.upcomingAppointments || 0) === 1 ? "" : "s"} on your schedule.`,
      href: tenantPath("/patient-portal/appointments"),
    },
    {
      severity: (stats.completedLabResults || 0) > 0 ? ("info" as const) : ("info" as const),
      title: "Lab Results",
      description: `${stats.completedLabResults || 0} completed result${(stats.completedLabResults || 0) === 1 ? "" : "s"} ready to review.`,
      href: tenantPath("/patient-portal/results"),
    },
  ];

  return (
    <RoleDashboardFrame
      roleLabel="Patient"
      eyebrow="Patient Portal"
      title="Your Care Snapshot"
      description="A privacy-conscious overview of appointments, medications, lab activity and billing."
      meta={[
        { label: "Scope", value: slug || "Workspace" },
        { label: "Record access", value: billing.hasPaymentClearance ? "Enabled" : "Review" },
        { label: "Guardian link", value: data.hasGuardianRole ? "Linked" : "Not linked" },
      ]}
      actions={
        <RoleDashboardRefreshButton
          onClick={() => void reload(true)}
          isRefreshing={state.isRefreshing}
        />
      }
      error={state.error || (enabled ? null : "No workspace context is available for this patient dashboard.")}
    >
      <ProfileModeToggle
        currentMode="patient"
        hasPatientRole
        hasGuardianRole={Boolean(data.hasGuardianRole)}
      />

      <RoleDashboardKpis
        isLoading={state.isLoading}
        items={[
          {
            title: "Upcoming Appointments",
            value: stats.upcomingAppointments || 0,
            description: "Visits on your schedule",
            icon: CalendarClock,
          },
          {
            title: "Active Medications",
            value: stats.activePrescriptions || 0,
            description: "Medication records on file",
            icon: Pill,
          },
          {
            title: "Outstanding Bills",
            value: stats.outstandingInvoices || 0,
            description: "Open billing records",
            icon: CreditCard,
          },
          {
            title: "Lab Results Ready",
            value: stats.completedLabResults || 0,
            description: "Completed result records",
            icon: Microscope,
          },
        ]}
      />

      <RoleDashboardMetricStrip
        isLoading={state.isLoading}
        items={[
          { label: "Vitals on file", value: vitalRecords.length, hint: "Most recent observations" },
          { label: "Recent visit", value: data.latestVisit ? "Recorded" : "None", hint: when(data.latestVisit?.date) },
          { label: "Outstanding balance", value: money.format(billing.outstandingAmount || 0), hint: "Across open invoices" },
          { label: "Open invoices", value: openInvoices.length, hint: "Billing records awaiting closure" },
        ]}
      />

      <RoleDashboardAlertPanel
        alerts={alerts}
        isLoading={state.isLoading}
        title="Portal Notices"
        description="Access and scheduling status without personal or clinical identifiers."
        emptyLabel="No portal notices at this time."
      />

      <RoleDashboardTabs
        isLoading={state.isLoading}
        tabs={[
          {
            value: "appointments",
            label: "Appointments",
            title: "Upcoming Appointments",
            description: "Timing and status only; open the full portal for visit detail.",
            content: (
              <RoleDashboardTimeline
                isLoading={state.isLoading}
                emptyLabel="No upcoming appointments."
                items={appointments.slice(0, 6).map((item) => ({
                  id: item.id,
                  title: "Scheduled visit",
                  subtitle: when(item.scheduledAt),
                  status: item.status || "scheduled",
                  href: tenantPath("/patient-portal/appointments"),
                }))}
              />
            ),
          },
          {
            value: "medications",
            label: "Medications",
            title: "Medication Records",
            description: "Record counts and status without medication identifiers.",
            content: (
              <RoleDashboardTimeline
                isLoading={state.isLoading}
                emptyLabel="No active medication records."
                items={prescriptions.slice(0, 6).map((item) => ({
                  id: item.id,
                  title: "Active medication record",
                  subtitle: `Issued ${when(item.prescribedAt)}`,
                  status: item.status || "active",
                  href: tenantPath("/patient-portal/prescriptions"),
                }))}
              />
            ),
          },
          {
            value: "results",
            label: "Lab Activity",
            title: "Recent Lab Records",
            description: "Result availability without test names or values.",
            content: (
              <RoleDashboardTimeline
                isLoading={state.isLoading}
                emptyLabel="No recent lab records."
                items={labResults.slice(0, 6).map((item) => ({
                  id: item.id,
                  title: item.hasResult ? "Result available" : "Result pending",
                  subtitle: `Ordered ${when(item.orderedAt)}`,
                  status: item.status || (item.hasResult ? "completed" : "pending"),
                  href: tenantPath("/patient-portal/results"),
                }))}
              />
            ),
          },
          {
            value: "billing",
            label: "Billing",
            title: "Open Invoices",
            description: "Amounts and due dates without clinical detail.",
            content: (
              <RoleDashboardTimeline
                isLoading={state.isLoading}
                emptyLabel="No open invoices."
                items={openInvoices.slice(0, 6).map((item) => ({
                  id: item.id,
                  title: "Open invoice",
                  subtitle: `Due ${when(item.dueDate)}`,
                  value: money.format(item.amountDue || 0),
                  status: item.status || "pending",
                  href: tenantPath("/patient-portal/billing"),
                }))}
              />
            ),
          },
        ]}
      />

      <RoleDashboardSection title="Quick Actions" description="Patient portal workflows.">
        <RoleDashboardQuickActions
          actions={[
            { label: "Book Appointment", href: tenantPath("/patient-portal/appointments/book"), description: "Request a new visit", icon: CalendarClock },
            { label: "My Health", href: tenantPath("/my-health"), description: "Open your health summary", icon: HeartPulse },
            { label: "Lab Results", href: tenantPath("/patient-portal/results"), description: "Review available results", icon: Microscope },
            { label: "Billing", href: tenantPath("/patient-portal/billing"), description: "Open invoices and payments", icon: CreditCard },
            { label: "Messages", href: tenantPath("/messages"), description: "Contact the care team", icon: Activity },
          ]}
        />
      </RoleDashboardSection>

      <div className="flex items-center gap-3 rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        <span>This overview intentionally omits patient identifiers, clinical values and raw record content.</span>
        <Link href={tenantPath("/my-health")} className="ml-auto font-medium text-foreground hover:underline">
          Open full portal
        </Link>
      </div>
    </RoleDashboardFrame>
  );
}
