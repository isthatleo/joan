"use client";

import { useEffect } from "react";
import Link from "next/link";
import {
  Activity,
  Bell,
  CheckCircle2,
  CreditCard,
  DollarSign,
  FileText,
  Plus,
  TrendingUp,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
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
import { useDashboardData } from "@/hooks/use-dashboard-data";
import { useTenantPath, useTenantSlug } from "@/hooks/useTenantPath";

type AccountantMetrics = {
  totalRevenue?: number;
  revenueGrowth?: number;
  pendingInvoices?: number;
  pendingPayments?: number;
  totalPatients?: number;
  collectionsRate?: number;
  outstandingBalance?: number;
  averagePaymentTime?: number;
};

type InvoiceRow = {
  id: string;
  invoiceNumber?: string | null;
  amount?: number;
  amountDue?: number;
  paidAmount?: number;
  status?: string;
  dueDate?: string | null;
  issueDate?: string | null;
};

type ActivityRow = {
  id: string;
  type?: string;
  title?: string;
  description?: string;
  amount?: number;
  timestamp?: string;
};

type AlertRow = {
  id: string;
  type?: string;
  title?: string;
  message?: string;
};

type InvoiceTableRow = {
  id: string;
  invoice: ReactNode;
  amount: ReactNode;
  status: ReactNode;
  due: ReactNode;
};

const EMPTY_METRICS: AccountantMetrics = {};
const moneyFormatter = new Intl.NumberFormat(undefined, {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

function money(value: number | undefined | null) {
  return moneyFormatter.format(Number(value || 0));
}

function when(value?: string | null) {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not set" : date.toLocaleDateString();
}

function statusCounts(rows: InvoiceRow[]) {
  const counts = rows.reduce<Record<string, number>>((acc, row) => {
    const key = row.status || "unknown";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
  return Object.entries(counts)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count);
}

export default function AccountantDashboard() {
  const slug = useTenantSlug();
  const tenantPath = useTenantPath();
  const enabled = Boolean(slug);
  const base = slug ? `/api/tenant/${encodeURIComponent(slug)}/accountant` : "";

  const metricsState = useDashboardData<AccountantMetrics>(base ? `${base}/dashboard` : "", {
    fallback: EMPTY_METRICS,
    enabled,
  });
  const invoicesState = useDashboardData<InvoiceRow[]>(base ? `${base}/invoices?recent=true` : "", {
    fallback: [],
    enabled,
  });
  const activitiesState = useDashboardData<ActivityRow[]>(base ? `${base}/activities` : "", {
    fallback: [],
    enabled,
  });
  const alertsState = useDashboardData<AlertRow[]>(base ? `${base}/alerts` : "", {
    fallback: [],
    enabled,
  });

  const reloadAll = async (refresh = false) => {
    await Promise.all([
      metricsState.reload(refresh),
      invoicesState.reload(refresh),
      activitiesState.reload(refresh),
      alertsState.reload(refresh),
    ]);
  };

  useEffect(() => {
    const interval = window.setInterval(() => void reloadAll(false), 30000);
    return () => window.clearInterval(interval);
  }, []);

  const metrics = metricsState.data || {};
  const invoices = invoicesState.data || [];
  const activities = activitiesState.data || [];
  const alerts = alertsState.data || [];
  const error = [metricsState.error, invoicesState.error, activitiesState.error, alertsState.error]
    .filter(Boolean)
    .join(" ");
  const isLoading = metricsState.isLoading || invoicesState.isLoading;
  const growth = Number(metrics.revenueGrowth || 0);

  const alertItems = alerts.slice(0, 3).map((item) => ({
    severity: item.type === "warning" ? ("warning" as const) : ("info" as const),
    title: item.id === "overdue-invoices" ? "Overdue Invoices" : item.id === "pending-payments" ? "Pending Payments" : "Financial Notice",
    description:
      item.id === "overdue-invoices"
        ? `${metrics.pendingInvoices || 0} invoice(s) currently need follow-up.`
        : item.id === "pending-payments"
          ? `${metrics.pendingPayments || 0} payment(s) are awaiting completion.`
          : "Review the financial operations queue for details.",
    href: tenantPath("/billing"),
  }));

  const tableRows: InvoiceTableRow[] = invoices.map((invoice) => ({
    id: invoice.id,
    invoice: (
      <div>
        <p className="font-medium text-foreground">{invoice.invoiceNumber || "Invoice record"}</p>
        <p className="mt-1 text-xs text-muted-foreground">Issued {when(invoice.issueDate)}</p>
      </div>
    ),
    amount: <span className="font-medium tabular-nums">{money(invoice.amount)}</span>,
    status: <DashboardStatusBadge status={(invoice.status || "pending").replace(/_/g, " ")} />,
    due: <span className="text-muted-foreground">{when(invoice.dueDate)}</span>,
  }));

  return (
    <RoleDashboardFrame
      roleLabel="Accountant"
      eyebrow="Financial Operations"
      title="Financial Overview"
      description="Revenue, invoicing, collections and payment activity for this workspace."
      meta={[
        { label: "Scope", value: slug || "Workspace" },
        { label: "Recent invoices", value: invoices.length },
        { label: "Collections", value: `${metrics.collectionsRate || 0}%` },
      ]}
      actions={
        <RoleDashboardRefreshButton
          onClick={() => void reloadAll(true)}
          isRefreshing={metricsState.isRefreshing || invoicesState.isRefreshing}
        />
      }
      error={error || (enabled ? null : "No workspace context is available for this financial dashboard.")}
    >
      <RoleDashboardKpis
        isLoading={isLoading}
        items={[
          {
            title: "Total Revenue",
            value: money(metrics.totalRevenue),
            description: "Year to date",
            icon: DollarSign,
            trend: growth ? { value: Math.abs(growth), isPositive: growth >= 0, label: "vs prior period" } : undefined,
          },
          {
            title: "Outstanding Balance",
            value: money(metrics.outstandingBalance),
            description: "Total due across open invoices",
            icon: CreditCard,
          },
          {
            title: "Collections Rate",
            value: `${metrics.collectionsRate || 0}%`,
            description: "Payment success rate",
            icon: CheckCircle2,
          },
          {
            title: "Pending Invoices",
            value: metrics.pendingInvoices || 0,
            description: `${metrics.pendingPayments || 0} payments in queue`,
            icon: Bell,
          },
        ]}
      />

      <RoleDashboardMetricStrip
        isLoading={isLoading}
        items={[
          { label: "Active accounts", value: metrics.totalPatients || 0, hint: "Patient accounts in scope" },
          { label: "Avg payment time", value: `${metrics.averagePaymentTime || 0} days`, hint: "Invoice to cash" },
          { label: "Recent invoices", value: invoices.length, hint: "Last 30 days" },
          { label: "Recent activities", value: activities.length, hint: "Payments and invoices" },
        ]}
      />

      <RoleDashboardAlertPanel
        alerts={alertItems}
        isLoading={alertsState.isLoading}
        title="Financial Alerts"
        description="Follow-up items derived from tenant billing records."
        emptyLabel="No active financial alerts. Collections are current."
      />

      <RoleDashboardTabs
        isLoading={isLoading}
        tabs={[
          {
            value: "invoices",
            label: "Recent Invoices",
            title: "Recent Invoices",
            description: "Invoice-level totals without patient identifiers.",
            content: (
              <RoleDashboardTable
                columns={[
                  { key: "invoice", label: "Invoice" },
                  { key: "amount", label: "Amount" },
                  { key: "status", label: "Status" },
                  { key: "due", label: "Due" },
                ]}
                rows={tableRows}
                isLoading={invoicesState.isLoading}
                emptyLabel="No recent invoices found."
              />
            ),
          },
          {
            value: "activity",
            label: "Activity",
            title: "Recent Activity",
            description: "Payment and invoice events from this workspace.",
            content: (
              <RoleDashboardTimeline
                isLoading={activitiesState.isLoading}
                emptyLabel="No recent financial activity."
                items={activities.slice(0, 8).map((item) => ({
                  id: item.id,
                  title: item.title || "Financial event",
                  subtitle: item.description || "Recorded activity",
                  value: item.amount ? money(item.amount) : undefined,
                  status: item.type || "recorded",
                  href: tenantPath(item.type === "payment" ? "/payments" : "/billing"),
                }))}
              />
            ),
          },
          {
            value: "distribution",
            label: "Distribution",
            title: "Invoice Status",
            description: "Status mix across recent invoices.",
            content: (
              <RoleDashboardDistributionGrid
                isLoading={invoicesState.isLoading}
                cards={[{ title: "Recent Invoice Status", items: statusCounts(invoices) }]}
              />
            ),
          },
        ]}
      />

      <RoleDashboardSection
        title="Quick Actions"
        description="Common accounting workflows."
      >
        <RoleDashboardQuickActions
          actions={[
            { label: "Create Invoice", href: tenantPath("/accountant/billing/invoices/new"), description: "Open invoice creation", icon: Plus },
            { label: "Record Payment", href: tenantPath("/accountant/payments/new"), description: "Log a new payment", icon: DollarSign },
            { label: "Revenue Report", href: tenantPath("/accountant/analytics/revenue"), description: "Open revenue analytics", icon: TrendingUp },
            { label: "Patient Accounts", href: tenantPath("/accountant/patients"), description: "Open account index", icon: Users },
            { label: "Financial Analysis", href: tenantPath("/accountant/analytics/financial"), description: "Review financial performance", icon: Activity },
            { label: "Insurance Claims", href: tenantPath("/accountant/insurance-claims"), description: "Open claims queue", icon: FileText },
          ]}
        />
      </RoleDashboardSection>

      <div className="flex items-center gap-3 rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
        <CreditCard className="h-4 w-4 shrink-0" />
        <span>Financial data is scoped to this workspace and shown without patient identifiers.</span>
        <Link href={tenantPath("/billing")} className="ml-auto font-medium text-foreground hover:underline">
          Open billing
        </Link>
      </div>
    </RoleDashboardFrame>
  );
}
