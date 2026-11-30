"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { AlertCircle, CheckCircle, Clock, CreditCard, Download, Eye, Loader2, Receipt, RefreshCw, Search, Wallet } from "lucide-react";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  SectionCard,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui";
import { DashboardMasthead, DashboardStatusBadge } from "@/components/zyraos-dashboard";

type Invoice = {
  id: string;
  invoiceNumber: string;
  patientName: string;
  patientEmail?: string;
  totalAmount: number;
  amountDue: number;
  paidAmount: number;
  status: string;
  dueDate?: string;
  description?: string;
  createdAt: string;
};

type Wage = {
  id: string;
  staffName: string;
  description: string;
  amount: number;
  currency: string;
  expenseDate: string;
  status: string;
  reference?: string;
};

type PlanUsage = {
  plan: { id: string; name: string; code: string; staffLimit: number; clientLimit: number; storageGb: number; monthlyPrice?: string; supportLevel?: string };
  limits: { staff: number; clients: number; storageGb: number };
  usage: { staff: number; clients: number; storageGb: number };
  overLimit: { staff: boolean; clients: boolean; storage: boolean };
  warnings: string[];
  upgrade: { required: boolean; plan: { name: string; code: string } | null; url: string; contactUrl: string };
};
type PlatformInvoice = {
  id: string;
  invoiceNumber: string;
  status: string;
  currency: string;
  total: number;
  amountPaid: number;
  amountDue: number;
  issuedAt: string;
  dueAt: string;
  paidAt?: string;
  periodStart?: string;
  periodEnd?: string;
  planName?: string;
  planCode?: string;
  notes?: string;
  lineItems?: Array<{ description?: string; quantity?: number; unitPrice?: number; amount?: number }>;
};

type BillingTab = "invoices" | "platform" | "wages";

const EMPTY_STATS = {
  totalInvoices: 0,
  paidInvoices: 0,
  pendingInvoices: 0,
  overdueInvoices: 0,
  totalBilled: 0,
  paidRevenue: 0,
  outstanding: 0,
  overdueAmount: 0,
  wageRequests: 0,
  pendingWages: 0,
  approvedWages: 0,
  paidWages: 0,
  wageLiability: 0,
};

function money(value: number) {
  return `$${Number(value || 0).toFixed(2)}`;
}

function formatDate(value?: string) {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not set" : date.toLocaleDateString();
}

function csvEscape(value: unknown) {
  const text = value == null ? "" : String(value);
  return text.includes(",") || text.includes('"') || text.includes("\n") ? `"${text.replace(/"/g, '""')}"` : text;
}

export default function BillingPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [platformInvoices, setPlatformInvoices] = useState<PlatformInvoice[]>([]);
  const [platformStats, setPlatformStats] = useState({ totalInvoices: 0, paidInvoices: 0, outstandingInvoices: 0, totalBilled: 0, totalPaid: 0, totalDue: 0 });
  const [wages, setWages] = useState<Wage[]>([]);
  const [stats, setStats] = useState(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [activeTab, setActiveTab] = useState<BillingTab>("invoices");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [planUsage, setPlanUsage] = useState<PlanUsage | null>(null);
  const [upgradeBusy, setUpgradeBusy] = useState(false);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const query = new URLSearchParams({ status: statusFilter });
      const [res, platformRes, planRes] = await Promise.all([
        fetch(`/api/tenant/${slug}/billing/admin?${query.toString()}`, { credentials: "include", cache: "no-store" }),
        fetch(`/api/tenant/${slug}/billing/platform-invoices`, { credentials: "include", cache: "no-store" }),
        fetch(`/api/tenant/${slug}/plan-usage`, { credentials: "include", cache: "no-store" }),
      ]);
      const data = await res.json().catch(() => null);
      const platformData = await platformRes.json().catch(() => null);
      const planData = await planRes.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to fetch billing data");
      if (!platformRes.ok) throw new Error(platformData?.error || "Failed to fetch platform invoices");
      setInvoices(Array.isArray(data?.invoices) ? data.invoices : []);
      setPlatformInvoices(Array.isArray(platformData?.invoices) ? platformData.invoices : []);
      setPlatformStats(platformData?.stats || { totalInvoices: 0, paidInvoices: 0, outstandingInvoices: 0, totalBilled: 0, totalPaid: 0, totalDue: 0 });
      setWages(Array.isArray(data?.wages) ? data.wages : []);
      setStats(data?.stats || EMPTY_STATS);
      if (planRes.ok) setPlanUsage(planData);
    } catch (loadError: any) {
      setError(loadError?.message || "Failed to fetch billing data");
      setInvoices([]);
      setPlatformInvoices([]);
      setWages([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (slug) load();
  }, [slug, statusFilter]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter((invoice) => [invoice.invoiceNumber, invoice.patientName, invoice.patientEmail, invoice.description, invoice.id].join(" ").toLowerCase().includes(q));
  }, [invoices, search]);

  const filteredWages = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return wages;
    return wages.filter((wage) => [wage.staffName, wage.description, wage.status, wage.reference].join(" ").toLowerCase().includes(q));
  }, [wages, search]);

  const filteredPlatformInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return platformInvoices.filter((invoice) => {
      const matchesSearch = !q || [invoice.invoiceNumber, invoice.planName, invoice.planCode, invoice.status, invoice.notes, invoice.id].join(" ").toLowerCase().includes(q);
      const matchesStatus = statusFilter === "all" || invoice.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [platformInvoices, search, statusFilter]);

  const runWageAction = async (wage: Wage, action: "approve_wage" | "reject_wage" | "mark_wage_paid") => {
    setBusyId(wage.id);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/tenant/${slug}/billing/admin`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ wageId: wage.id, action }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Wage update failed");
      setNotice("Wage request updated.");
      await load(true);
    } catch (actionError: any) {
      setError(actionError?.message || "Wage update failed");
    } finally {
      setBusyId("");
    }
  };

  const requestUpgrade = async () => {
    const requestedPlanCode = planUsage?.upgrade?.plan?.code || planUsage?.plan?.code;
    if (!requestedPlanCode) return;
    setUpgradeBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/tenant/${slug}/billing/upgrade-request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ planCode: requestedPlanCode }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to request upgrade");
      setNotice(`Upgrade request sent for ${data?.request?.requestedPlanName || requestedPlanCode}.`);
    } catch (requestError: any) {
      setError(requestError?.message || "Failed to request upgrade");
    } finally {
      setUpgradeBusy(false);
    }
  };

  const exportCsv = () => {
    const rows = activeTab === "invoices"
      ? [["Invoice", "Patient", "Total", "Paid", "Due", "Status", "Due Date"], ...filteredInvoices.map((i) => [i.invoiceNumber, i.patientName, i.totalAmount, i.paidAmount, i.amountDue, i.status, i.dueDate || ""])]
      : activeTab === "platform"
        ? [["Invoice", "Plan", "Total", "Paid", "Due", "Status", "Issued", "Due Date"], ...filteredPlatformInvoices.map((i) => [i.invoiceNumber, i.planName || "", i.total, i.amountPaid, i.amountDue, i.status, i.issuedAt, i.dueAt])]
      : [["Staff", "Description", "Amount", "Currency", "Status", "Date"], ...filteredWages.map((w) => [w.staffName, w.description, w.amount, w.currency, w.status, w.expenseDate])];
    const blob = new Blob([rows.map((row) => row.map(csvEscape).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `billing-${activeTab}-${slug}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const controlClass = "inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted disabled:opacity-60";

  if (loading) {
    return <SectionCard className="flex min-h-[60vh] items-center justify-center"><Loader2 className="size-8 animate-spin text-primary" /></SectionCard>;
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <DashboardMasthead
        eyebrow="Financial Management"
        title="Billing & Finance Oversight"
        description="Track invoices, payments, outstanding balances, and wage approvals. Admins can review and update status but cannot create patient invoices."
        actions={
          <>
            <button onClick={() => load(true)} disabled={refreshing} className={controlClass}>
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button onClick={exportCsv} className={controlClass}>
              <Download className="size-4" />
              Export CSV
            </button>
          </>
        }
      />

      {(error || notice) && (
        <SectionCard className={error ? "border-destructive/30 bg-destructive/10 text-sm text-destructive" : "border-success/30 bg-success/10 text-sm text-success-soft-foreground"}>
          {error || notice}
        </SectionCard>
      )}

      {planUsage && (
        <div id="plan" className="min-w-0">
          <SectionCard
            title="Subscription Plan"
          description="Current usage versus plan limits. Creation is never blocked; when a limit is reached, request an upgrade."
          actions={
            <>
              <button onClick={requestUpgrade} disabled={upgradeBusy} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60">
                {upgradeBusy ? <Loader2 className="size-4 animate-spin" /> : <CreditCard className="size-4" />}
                Request upgrade
              </button>
              <Link href="/contact" className={controlClass}>Contact</Link>
            </>
          }
        >
          <div className="flex flex-col gap-4">
            <h2 className="text-xl font-semibold text-foreground">{planUsage.plan.name}</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {([
                { key: "staff", label: "Staff / Users", used: planUsage.usage.staff, limit: planUsage.limits.staff, unit: "" },
                { key: "clients", label: "Patients / Clients", used: planUsage.usage.clients, limit: planUsage.limits.clients, unit: "" },
                { key: "storage", label: "Storage", used: planUsage.usage.storageGb, limit: planUsage.limits.storageGb, unit: " GB" },
              ] as const).map((item) => {
                const pct = item.limit > 0 ? Math.min(100, Math.round((item.used / item.limit) * 100)) : 0;
                const over = (planUsage.overLimit as any)[item.key === "storage" ? "storage" : item.key];
                return (
                  <div key={item.key} className="min-w-0 rounded-xl border border-border bg-background p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                      <p className="font-medium text-foreground">{item.label}</p>
                      <p className={`text-xs font-semibold ${over ? "text-warning-soft-foreground" : "text-muted-foreground"}`}>{item.used}{item.unit} / {item.limit}{item.unit}</p>
                    </div>
                    <div className="mt-3 h-2 rounded-full bg-muted"><div className={`h-2 rounded-full ${over ? "bg-warning" : "bg-primary"}`} style={{ width: `${pct}%` }} /></div>
                    <p className="mt-2 text-xs text-muted-foreground">{over ? "Limit reached — creation still allowed." : `${Math.max(0, 100 - pct)}% capacity remaining.`}</p>
                  </div>
                );
              })}
            </div>
            <div className="rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning-soft-foreground">
              <p className="font-medium">Recommended next plan: {planUsage.upgrade.plan?.name || "Contact support for a custom plan"}</p>
              <p className="mt-1">You can continue creating staff, clients, and uploads even when limits are exceeded. Requesting an upgrade notifies the platform team; it does not change your plan automatically.</p>
            </div>
          </div>
          </SectionCard>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Paid Revenue" value={money(stats.paidRevenue)} icon={Wallet} tone="success" />
        <StatCard title="Outstanding" value={money(stats.outstanding)} icon={Clock} tone="warning" />
        <StatCard title="Overdue" value={money(stats.overdueAmount)} icon={AlertCircle} tone="destructive" />
        <StatCard title="Invoices" value={stats.totalInvoices} icon={Receipt} tone="info" />
        <StatCard title="Platform Due" value={money(platformStats.totalDue)} icon={CreditCard} tone="neutral" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Collection Rate" value={`${stats.totalBilled ? Math.round((stats.paidRevenue / stats.totalBilled) * 100) : 0}%`} tone="primary" />
        <StatCard title="Paid Invoices" value={stats.paidInvoices} tone="success" />
        <StatCard title="Super Admin Invoices" value={platformStats.totalInvoices} tone="info" />
        <StatCard title="Wage Liability" value={money(stats.wageLiability)} tone="warning" />
      </div>

      <SectionCard title="Filters" description="Search across invoices, plans, and wage requests." leadIcon={<Search className="size-4" />}>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_180px]">
          <div className="relative min-w-0">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search invoices, patients, wage requests..." className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-4 text-sm outline-none focus:border-primary/50" />
          </div>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-sm">
            <option value="all">All invoice status</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
            <option value="overdue">Overdue</option>
          </select>
        </div>
      </SectionCard>

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as BillingTab)} className="gap-6">
        <SectionCard title="Billing Sections" description="Invoices, platform charges, and wage approvals.">
          <TabsList className="flex h-auto max-w-full flex-wrap justify-start gap-1 rounded-xl bg-muted/70 p-1">
            <TabsTrigger value="invoices" className="rounded-lg px-4 py-2 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">Invoice Tracking <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs">{filteredInvoices.length}</span></TabsTrigger>
            <TabsTrigger value="platform" className="rounded-lg px-4 py-2 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">Hospital Invoices <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs">{filteredPlatformInvoices.length}</span></TabsTrigger>
            <TabsTrigger value="wages" className="rounded-lg px-4 py-2 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">Wage Approvals <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs">{filteredWages.length}</span></TabsTrigger>
          </TabsList>
        </SectionCard>

        <TabsContent value="invoices" className="mt-0">
          <SectionCard title="Patient Invoices" description="Invoice-level billing status and balances." flush>
            <div className="overflow-x-auto">
            <Table className="min-w-[980px]">
              <TableHeader>
                <TableRow>
                  <TableHead className="px-5 py-3">Invoice</TableHead>
                  <TableHead className="px-5 py-3">Patient</TableHead>
                  <TableHead className="px-5 py-3">Amount</TableHead>
                  <TableHead className="px-5 py-3">Status</TableHead>
                  <TableHead className="px-5 py-3">Due</TableHead>
                  <TableHead className="px-5 py-3 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredInvoices.length === 0 ? <TableRow><TableCell colSpan={6} className="py-16 text-center text-muted-foreground">No invoices found.</TableCell></TableRow> : filteredInvoices.map((invoice) => (
                  <TableRow key={invoice.id}>
                    <TableCell className="px-5 py-3"><p className="font-mono font-semibold">#{invoice.invoiceNumber}</p><p className="text-xs text-muted-foreground">{formatDate(invoice.createdAt)}</p></TableCell>
                    <TableCell className="px-5 py-3"><p className="font-semibold">{invoice.patientName}</p><p className="text-xs text-muted-foreground">{invoice.patientEmail || "No email"}</p></TableCell>
                    <TableCell className="px-5 py-3"><p className="font-semibold">{money(invoice.totalAmount)}</p><p className="text-xs text-muted-foreground">Due {money(invoice.amountDue)}</p></TableCell>
                    <TableCell className="px-5 py-3"><DashboardStatusBadge status={invoice.status} /></TableCell>
                    <TableCell className="px-5 py-3">{formatDate(invoice.dueDate)}</TableCell>
                    <TableCell className="px-5 py-3">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Link href={`/tenant/${slug}/billing/invoices/${invoice.id}`} className={controlClass}><Eye className="size-4" />View</Link>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
          </SectionCard>
        </TabsContent>

        <TabsContent value="platform" className="mt-0">
          <div className="flex min-w-0 flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard title="Billed By Platform" value={money(platformStats.totalBilled)} tone="primary" />
              <StatCard title="Paid To Platform" value={money(platformStats.totalPaid)} tone="success" />
              <StatCard title="Outstanding" value={money(platformStats.totalDue)} tone="warning" />
            </div>

            <SectionCard
              title="Invoices From Super Admin"
              description="Includes provisioning invoices, subscriptions, prepaid invoices, monthly fees, maintenance, and manual platform charges."
              flush
            >
              <div className="overflow-x-auto">
              <Table className="min-w-[920px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="px-5 py-3">Invoice</TableHead>
                    <TableHead className="px-5 py-3">Plan / Period</TableHead>
                    <TableHead className="px-5 py-3">Amount</TableHead>
                    <TableHead className="px-5 py-3">Status</TableHead>
                    <TableHead className="px-5 py-3">Due</TableHead>
                    <TableHead className="px-5 py-3">Items</TableHead>
                    <TableHead className="px-5 py-3 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPlatformInvoices.length === 0 ? <TableRow><TableCell colSpan={7} className="py-16 text-center text-muted-foreground">No hospital invoices found.</TableCell></TableRow> : filteredPlatformInvoices.map((invoice) => (
                    <TableRow key={invoice.id}>
                      <TableCell className="px-5 py-3"><p className="font-mono font-semibold">#{invoice.invoiceNumber}</p><p className="text-xs text-muted-foreground">Issued {formatDate(invoice.issuedAt)}</p></TableCell>
                      <TableCell className="px-5 py-3"><p className="font-semibold">{invoice.planName || "Platform invoice"}</p><p className="text-xs text-muted-foreground">{invoice.periodStart ? `${formatDate(invoice.periodStart)} - ${formatDate(invoice.periodEnd)}` : invoice.planCode || "Manual charge"}</p></TableCell>
                      <TableCell className="px-5 py-3"><p className="font-semibold">{invoice.currency} {invoice.total.toFixed(2)}</p><p className="text-xs text-muted-foreground">Due {invoice.currency} {invoice.amountDue.toFixed(2)}</p></TableCell>
                      <TableCell className="px-5 py-3"><DashboardStatusBadge status={invoice.status} /></TableCell>
                      <TableCell className="px-5 py-3">{formatDate(invoice.dueAt)}</TableCell>
                      <TableCell className="px-5 py-3"><p className="text-sm">{invoice.lineItems?.length || 0} line items</p><p className="text-xs text-muted-foreground">{invoice.notes || "No notes"}</p></TableCell>
                      <TableCell className="px-5 py-3">
                        <div className="flex flex-wrap justify-end gap-2">
                          <Link href={`/tenant/${slug}/billing/platform-invoices/${invoice.id}`} className={controlClass}><Eye className="size-4" />View</Link>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>
            </SectionCard>
          </div>
        </TabsContent>

        <TabsContent value="wages" className="mt-0">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {filteredWages.length === 0 ? <SectionCard className="min-w-0 text-center text-muted-foreground sm:col-span-2 xl:col-span-4">No wage approval requests found.</SectionCard> : filteredWages.map((wage) => (
              <Card key={wage.id} className="min-w-0 p-4">
                <CardHeader className="flex flex-row items-start justify-between gap-3 pb-2">
                  <div className="min-w-0">
                    <CardTitle className="text-base font-semibold">{wage.staffName}</CardTitle>
                    <p className="mt-1 text-sm text-muted-foreground">{wage.description}</p>
                  </div>
                  <DashboardStatusBadge status={wage.status} />
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                    <div className="min-w-0 rounded-lg bg-background p-3"><p className="text-muted-foreground">Amount</p><p className="font-semibold">{wage.currency} {wage.amount.toFixed(2)}</p></div>
                    <div className="min-w-0 rounded-lg bg-background p-3"><p className="text-muted-foreground">Date</p><p className="font-semibold">{formatDate(wage.expenseDate)}</p></div>
                    <div className="min-w-0 rounded-lg bg-background p-3"><p className="text-muted-foreground">Reference</p><p className="font-semibold">{wage.reference || "-"}</p></div>
                  </div>
                </CardContent>
                <CardFooter className="flex flex-wrap justify-end gap-2 px-0 pb-0">
                  {["pending", "open"].includes(wage.status) && <button disabled={busyId === wage.id} onClick={() => runWageAction(wage, "approve_wage")} className="rounded-lg border border-info/30 bg-info-soft px-3 py-2 text-xs font-medium text-info-soft-foreground hover:bg-info-soft/70 disabled:opacity-60">Approve</button>}
                  {wage.status === "approved" && <button disabled={busyId === wage.id} onClick={() => runWageAction(wage, "mark_wage_paid")} className="rounded-lg border border-success/30 bg-success-soft px-3 py-2 text-xs font-medium text-success-soft-foreground hover:bg-success-soft/70 disabled:opacity-60">Mark paid</button>}
                  {!["paid", "rejected"].includes(wage.status) && <button disabled={busyId === wage.id} onClick={() => runWageAction(wage, "reject_wage")} className="rounded-lg border border-destructive/30 bg-destructive-soft px-3 py-2 text-xs font-medium text-destructive hover:bg-destructive-soft/70 disabled:opacity-60">Reject</button>}
                </CardFooter>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
