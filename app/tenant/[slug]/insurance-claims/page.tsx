"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle,
  Clock,
  Download,
  Eye,
  FileText,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  X,
  XCircle,
} from "lucide-react";
import {
  Card,
  CardContent,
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
} from "@/components/ui";
import { DashboardDefinitionList, DashboardMasthead, DashboardStatusBadge } from "@/components/zyraos-dashboard";

type Claim = {
  id: string;
  claimNumber: string;
  invoiceId: string;
  invoiceNumber: string;
  patient: { id: string; name: string; mrn: string; phone: string; email: string };
  provider: string;
  policyNumber: string;
  service: { type: string; description: string; billedAmount: number; amountDue: number; invoiceStatus: string };
  claimAmount: number;
  approvedAmount: number;
  status: string;
  submittedAt: string;
  processedAt: string;
  denialReason: string;
  appealDeadline: string;
  notes: string;
  documents: any[];
  ageDays: number;
};

type Payload = {
  claims: Claim[];
  stats: {
    totalClaims: number;
    approvedClaims: number;
    deniedClaims: number;
    pendingClaims: number;
    totalClaimed: number;
    totalApproved: number;
    outstandingAmount: number;
    approvalRate: number;
    denialRate: number;
    averageProcessingDays: number;
    averageClaimValue: number;
  };
  providers: Array<{ provider: string; claims: number; approved: number; denied: number; pending: number; claimed: number; approvedAmount: number; approvalRate: number }>;
  trends: Array<{ label: string; submitted: number; approved: number; claimed: number }>;
  aging: { under7: number; days7to30: number; over30: number };
  attention: Claim[];
};

const EMPTY: Payload = {
  claims: [],
  stats: {
    totalClaims: 0,
    approvedClaims: 0,
    deniedClaims: 0,
    pendingClaims: 0,
    totalClaimed: 0,
    totalApproved: 0,
    outstandingAmount: 0,
    approvalRate: 0,
    denialRate: 0,
    averageProcessingDays: 0,
    averageClaimValue: 0,
  },
  providers: [],
  trends: [],
  aging: { under7: 0, days7to30: 0, over30: 0 },
  attention: [],
};

function money(value: number) {
  return `$${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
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

export default function InsuranceClaimsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [payload, setPayload] = useState<Payload>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [providerFilter, setProviderFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("all");
  const [selectedClaim, setSelectedClaim] = useState<Claim | null>(null);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const res = await fetch(`/api/tenant/${slug}/insurance-claims`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to load insurance claims");
      setPayload({ ...EMPTY, ...data });
    } catch (loadError: any) {
      setError(loadError?.message || "Failed to load insurance claims");
      setPayload(EMPTY);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (slug) load();
  }, [slug]);

  const filteredClaims = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payload.claims.filter((claim) => {
      const matchesSearch = !q || [
        claim.claimNumber,
        claim.invoiceNumber,
        claim.patient.name,
        claim.patient.mrn,
        claim.provider,
        claim.policyNumber,
        claim.status,
      ].join(" ").toLowerCase().includes(q);
      const matchesStatus = statusFilter === "all" || claim.status === statusFilter;
      const matchesProvider = providerFilter === "all" || claim.provider === providerFilter;
      const submitted = claim.submittedAt ? new Date(claim.submittedAt) : null;
      const days = submitted ? Math.floor((Date.now() - submitted.getTime()) / 86400000) : 0;
      const matchesDate = dateFilter === "all" || (dateFilter === "week" && days <= 7) || (dateFilter === "month" && days <= 30) || (dateFilter === "quarter" && days <= 90);
      return matchesSearch && matchesStatus && matchesProvider && matchesDate;
    });
  }, [payload.claims, search, statusFilter, providerFilter, dateFilter]);

  const resetFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setProviderFilter("all");
    setDateFilter("all");
  };

  const exportCsv = () => {
    const rows = [
      ["Claim", "Patient", "Provider", "Policy", "Status", "Claimed", "Approved", "Submitted", "Processed"],
      ...filteredClaims.map((claim) => [
        claim.claimNumber,
        claim.patient.name,
        claim.provider,
        claim.policyNumber,
        claim.status,
        claim.claimAmount,
        claim.approvedAmount,
        claim.submittedAt,
        claim.processedAt,
      ]),
    ];
    const blob = new Blob([rows.map((row) => row.map(csvEscape).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `insurance-claims-${slug}-${new Date().toISOString().slice(0, 10)}.csv`;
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
        eyebrow="Finance Analytics"
        title="Insurance Claims"
        description="Read-only claim oversight for reimbursements, payer performance, denials, aging, and reimbursement exposure."
        actions={
          <>
            <button onClick={() => load(true)} disabled={refreshing} className={controlClass}><RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />Refresh</button>
            <button onClick={exportCsv} className={controlClass}><Download className="size-4" />Export CSV</button>
            <button onClick={resetFilters} className={controlClass}><Filter className="size-4" />Reset filters</button>
          </>
        }
      />

      {error && <SectionCard className="border-destructive/30 bg-destructive/10 text-sm text-destructive">{error}</SectionCard>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Total Claims" value={payload.stats.totalClaims} icon={ShieldCheck} tone="info" />
        <StatCard title="Approval Rate" value={`${payload.stats.approvalRate}%`} icon={TrendingUp} tone="success" />
        <StatCard title="Total Claimed" value={money(payload.stats.totalClaimed)} icon={FileText} tone="warning" />
        <StatCard title="Approved" value={money(payload.stats.totalApproved)} icon={CheckCircle} tone="success" />
        <StatCard title="Outstanding" value={money(payload.stats.outstandingAmount)} icon={Clock} tone="neutral" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SectionCard title="Pending Claims"><p className="text-3xl font-bold">{payload.stats.pendingClaims}</p></SectionCard>
        <SectionCard title="Denied Claims"><p className="text-3xl font-bold">{payload.stats.deniedClaims}</p></SectionCard>
        <SectionCard title="Denial Rate"><p className="text-3xl font-bold">{payload.stats.denialRate}%</p></SectionCard>
        <SectionCard title="Avg Processing"><p className="text-3xl font-bold">{payload.stats.averageProcessingDays}d</p></SectionCard>
      </div>

      <SectionCard title="Claims Filters" description="Narrow the worklist by claim status, payer, and submission date." leadIcon={<Filter className="size-4" />}>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_170px_220px_170px]">
          <div className="relative min-w-0">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search claims, patients, providers, policies..." className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-4 text-sm outline-none focus:border-primary/50" />
          </div>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-sm">
            <option value="all">All status</option>
            <option value="submitted">Submitted</option>
            <option value="under_review">Under review</option>
            <option value="approved">Approved</option>
            <option value="paid">Paid</option>
            <option value="denied">Denied</option>
            <option value="appealed">Appealed</option>
          </select>
          <select value={providerFilter} onChange={(event) => setProviderFilter(event.target.value)} className="min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-sm">
            <option value="all">All providers</option>
            {payload.providers.map((provider) => <option key={provider.provider} value={provider.provider}>{provider.provider}</option>)}
          </select>
          <select value={dateFilter} onChange={(event) => setDateFilter(event.target.value)} className="min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-sm">
            <option value="all">Any date</option>
            <option value="week">Last 7 days</option>
            <option value="month">Last 30 days</option>
            <option value="quarter">Last 90 days</option>
          </select>
        </div>
      </SectionCard>

      <div className="grid min-w-0 gap-6 xl:grid-cols-[1.4fr_1fr]">
        <SectionCard
          title="Claims Worklist"
          description={`${filteredClaims.length} claims match the current filters.`}
          flush
          className="min-w-0"
        >
          <div className="overflow-x-auto">
          <Table className="min-w-[980px]">
            <TableHeader>
              <TableRow>
                <TableHead className="px-5 py-3">Claim</TableHead>
                <TableHead className="px-5 py-3">Patient</TableHead>
                <TableHead className="px-5 py-3">Provider</TableHead>
                <TableHead className="px-5 py-3">Amount</TableHead>
                <TableHead className="px-5 py-3">Status</TableHead>
                <TableHead className="px-5 py-3">Aging</TableHead>
                <TableHead className="px-5 py-3 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredClaims.length === 0 ? (
                <TableRow><TableCell colSpan={7} className="py-16 text-center text-muted-foreground">No insurance claims found for these filters.</TableCell></TableRow>
              ) : filteredClaims.map((claim) => (
                <TableRow key={claim.id} className="hover:bg-muted/30">
                  <TableCell className="px-5 py-3"><p className="font-mono font-semibold">{claim.claimNumber}</p><p className="text-xs text-muted-foreground">{claim.invoiceNumber || "No invoice number"}</p></TableCell>
                  <TableCell className="px-5 py-3"><p className="font-semibold">{claim.patient.name}</p><p className="text-xs text-muted-foreground">{claim.patient.mrn || claim.patient.email || "No patient identifier"}</p></TableCell>
                  <TableCell className="px-5 py-3"><p className="font-semibold">{claim.provider}</p><p className="text-xs text-muted-foreground">{claim.policyNumber || "No policy number"}</p></TableCell>
                  <TableCell className="px-5 py-3"><p className="font-semibold">{money(claim.claimAmount)}</p><p className="text-xs text-muted-foreground">Approved {money(claim.approvedAmount)}</p></TableCell>
                  <TableCell className="px-5 py-3"><DashboardStatusBadge status={claim.status} /></TableCell>
                  <TableCell className="px-5 py-3"><p className="font-medium">{claim.ageDays} days</p><p className="text-xs text-muted-foreground">{formatDate(claim.submittedAt)}</p></TableCell>
                  <TableCell className="px-5 py-3 text-right"><button onClick={() => setSelectedClaim(claim)} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-xs font-semibold hover:bg-muted"><Eye className="size-3" />View</button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
        </SectionCard>

        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard title="Payer Performance" description="Approval rates by insurance provider." leadIcon={<BarChart3 className="size-4" />}>
            <div className="space-y-3">
              {payload.providers.length === 0 ? <p className="text-sm text-muted-foreground">No provider data available.</p> : payload.providers.slice(0, 6).map((provider) => (
                <div key={provider.provider} className="min-w-0 rounded-lg border border-border bg-background p-3">
                  <div className="flex flex-wrap items-center justify-between gap-3"><p className="font-semibold">{provider.provider}</p><p className="text-sm text-muted-foreground">{provider.approvalRate}% approved</p></div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, provider.approvalRate)}%` }} /></div>
                  <p className="mt-2 text-xs text-muted-foreground">{provider.claims} claims - {money(provider.claimed)} claimed</p>
                </div>
              ))}
            </div>
          </SectionCard>

          <SectionCard title="Claim Aging" description="Outstanding claims grouped by age.">
            <div className="grid grid-cols-1 gap-3 text-center text-sm sm:grid-cols-3">
              <div className="min-w-0 rounded-lg bg-background p-3"><p className="text-2xl font-bold">{payload.aging.under7}</p><p className="text-muted-foreground">&lt; 7 days</p></div>
              <div className="min-w-0 rounded-lg bg-background p-3"><p className="text-2xl font-bold">{payload.aging.days7to30}</p><p className="text-muted-foreground">7-30 days</p></div>
              <div className="min-w-0 rounded-lg bg-background p-3"><p className="text-2xl font-bold">{payload.aging.over30}</p><p className="text-muted-foreground">&gt; 30 days</p></div>
            </div>
          </SectionCard>

          <SectionCard title="Six Month Trend" description="Submitted, approved, and claimed amounts by period.">
            <div className="space-y-3">
              {payload.trends.map((item, index) => (
                <div key={`${item.label}-${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm">
                  <span className="font-semibold">{item.label}</span>
                  <span className="text-muted-foreground">{item.submitted} submitted / {item.approved} approved / {money(item.claimed)}</span>
                </div>
              ))}
            </div>
          </SectionCard>
        </div>
      </div>

      <SectionCard title="Attention Queue" description="High-risk claims that need admin attention.">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {payload.attention.length === 0 ? <p className="text-sm text-muted-foreground">No high-risk claims currently need admin attention.</p> : payload.attention.map((claim) => (
            <button key={claim.id} onClick={() => setSelectedClaim(claim)} className="min-w-0 rounded-lg border border-border bg-background p-4 text-left hover:bg-muted/50">
              <div className="flex flex-wrap items-center justify-between gap-3"><p className="font-semibold">{claim.claimNumber}</p><DashboardStatusBadge status={claim.status} /></div>
              <p className="mt-1 text-sm text-muted-foreground">{claim.patient.name} - {claim.provider} - {claim.ageDays} days old</p>
            </button>
          ))}
        </div>
      </SectionCard>

      {selectedClaim && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="max-h-[90vh] w-full max-w-3xl overflow-y-auto p-4 sm:p-6">
            <CardHeader className="flex flex-row items-start justify-between gap-4 pb-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Claim detail</p>
                <CardTitle className="mt-1 text-xl font-semibold">{selectedClaim.claimNumber}</CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">{selectedClaim.patient.name} - {selectedClaim.provider}</p>
              </div>
              <button onClick={() => setSelectedClaim(null)} className="rounded-lg border border-border p-2 hover:bg-muted"><X className="size-4" /></button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Card className="min-w-0 p-4"><p className="text-xs uppercase text-muted-foreground">Claimed</p><p className="mt-2 text-xl font-semibold">{money(selectedClaim.claimAmount)}</p></Card>
                <Card className="min-w-0 p-4"><p className="text-xs uppercase text-muted-foreground">Approved</p><p className="mt-2 text-xl font-semibold">{money(selectedClaim.approvedAmount)}</p></Card>
                <Card className="min-w-0 p-4"><p className="text-xs uppercase text-muted-foreground">Status</p><div className="mt-2"><DashboardStatusBadge status={selectedClaim.status} /></div></Card>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <SectionCard title="Patient and policy">
                  <DashboardDefinitionList items={[
                    { label: "MRN", value: selectedClaim.patient.mrn || "Not set", mono: true },
                    { label: "Email", value: selectedClaim.patient.email || "Not set" },
                    { label: "Phone", value: selectedClaim.patient.phone || "Not set", mono: true },
                    { label: "Policy", value: selectedClaim.policyNumber || "Not set", mono: true },
                  ]} />
                </SectionCard>
                <SectionCard title="Timeline">
                  <DashboardDefinitionList items={[
                    { label: "Submitted", value: formatDate(selectedClaim.submittedAt) },
                    { label: "Processed", value: formatDate(selectedClaim.processedAt) },
                    { label: "Appeal deadline", value: formatDate(selectedClaim.appealDeadline) },
                    { label: "Age", value: `${selectedClaim.ageDays} days` },
                  ]} />
                </SectionCard>
              </div>
              <SectionCard title="Service and payer notes">
                <CardContent className="space-y-3 text-sm text-muted-foreground">
                  <p>{selectedClaim.service.description}</p>
                  {selectedClaim.denialReason && <p className="text-destructive">Denial reason: {selectedClaim.denialReason}</p>}
                  {selectedClaim.notes && <p>{selectedClaim.notes}</p>}
                </CardContent>
              </SectionCard>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
