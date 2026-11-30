"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { AlertTriangle, CheckCircle, Download, Eye, Filter, History, Loader2, RefreshCw, Search, Shield, User, X, XCircle } from "lucide-react";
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

type AuditLog = {
  id: string;
  timestamp: string;
  user: { id: string; name: string; role: string; email: string; avatar: string };
  action: string;
  resource: string;
  resourceId: string;
  details: string;
  ipAddress: string;
  userAgent: string;
  status: "success" | "warning" | "error";
  category: string;
  metadata: Record<string, unknown>;
  oldValue?: unknown;
  newValue?: unknown;
};

type Payload = { logs: AuditLog[]; stats: { total: number; success: number; warning: number; error: number; uniqueUsers: number; categories: Record<string, number>; topUsers: Array<{ name: string; count: number }> } };
const EMPTY: Payload = { logs: [], stats: { total: 0, success: 0, warning: 0, error: 0, uniqueUsers: 0, categories: {}, topUsers: [] } };

function csvEscape(value: unknown) {
  const text = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  return text.includes(",") || text.includes('"') || text.includes("\n") ? `"${text.replace(/"/g, '""')}"` : text;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not set" : date.toLocaleString();
}

export default function AuditLogsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [payload, setPayload] = useState<Payload>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateRange, setDateRange] = useState("7d");
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [error, setError] = useState("");

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const query = new URLSearchParams({ category: categoryFilter, status: statusFilter, dateRange });
      const res = await fetch(`/api/tenant/${slug}/compliance/audit?${query.toString()}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to load audit logs");
      setPayload({ ...EMPTY, ...data });
    } catch (loadError: any) {
      setError(loadError?.message || "Failed to load audit logs");
      setPayload(EMPTY);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (slug) load();
  }, [slug, categoryFilter, statusFilter, dateRange]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return payload.logs;
    return payload.logs.filter((log) => [log.user.name, log.user.email, log.user.role, log.action, log.resource, log.details, log.ipAddress, log.category, log.status].join(" ").toLowerCase().includes(q));
  }, [payload.logs, search]);

  const exportCsv = () => {
    const rows = [["timestamp", "user", "role", "email", "action", "resource", "resourceId", "status", "category", "details", "ipAddress", "userAgent"], ...filteredLogs.map((log) => [log.timestamp, log.user.name, log.user.role, log.user.email, log.action, log.resource, log.resourceId, log.status, log.category, log.details, log.ipAddress, log.userAgent])];
    const blob = new Blob([rows.map((row) => row.map(csvEscape).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `tenant-audit-${slug}-${dateRange}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const resetFilters = () => {
    setSearch("");
    setCategoryFilter("all");
    setStatusFilter("all");
    setDateRange("7d");
  };

  const controlClass = "inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted disabled:opacity-60";

  if (loading) return <SectionCard className="flex min-h-[60vh] items-center justify-center"><Loader2 className="size-8 animate-spin text-primary" /></SectionCard>;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <DashboardMasthead
        eyebrow="Security & Compliance"
        title="Audit Logs"
        description="Tenant-wide audit trail across all dashboards, users, entities, and system actions."
        actions={
          <>
            <button onClick={() => load(true)} disabled={refreshing} className={controlClass}><RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />Refresh</button>
            <button onClick={exportCsv} disabled={!filteredLogs.length} className={controlClass}><Download className="size-4" />Export CSV</button>
            <button onClick={resetFilters} className={controlClass}><Filter className="size-4" />Reset filters</button>
          </>
        }
      />

      {error && <SectionCard className="border-destructive/30 bg-destructive/10 text-sm text-destructive">{error}</SectionCard>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Events" value={payload.stats.total} icon={History} tone="info" />
        <StatCard title="Success" value={payload.stats.success} icon={CheckCircle} tone="success" />
        <StatCard title="Warnings" value={payload.stats.warning} icon={AlertTriangle} tone="warning" />
        <StatCard title="Errors" value={payload.stats.error} icon={XCircle} tone="destructive" />
        <StatCard title="Users" value={payload.stats.uniqueUsers} icon={User} tone="primary" />
      </div>

      <SectionCard title="Filters" description="Narrow the event stream by actor, category, status, and period." leadIcon={<Filter className="size-4" />}>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_180px_160px_160px]">
          <div className="relative min-w-0"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search users, actions, resources, details..." className="w-full rounded-lg border border-border bg-background py-2.5 pl-10 pr-4 text-sm outline-none focus:border-primary/50" /></div>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-sm"><option value="all">All categories</option><option value="authentication">Authentication</option><option value="data">Data</option><option value="system">System</option><option value="security">Security</option><option value="compliance">Compliance</option></select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-sm"><option value="all">All status</option><option value="success">Success</option><option value="warning">Warning</option><option value="error">Error</option></select>
          <select value={dateRange} onChange={(e) => setDateRange(e.target.value)} className="min-w-0 rounded-lg border border-border bg-background px-3 py-2.5 text-sm"><option value="1d">Last 24 hours</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option><option value="1y">Last year</option></select>
        </div>
      </SectionCard>

      <div className="grid min-w-0 gap-6 xl:grid-cols-[1.4fr_0.6fr]">
        <SectionCard
          title="Audit Event Stream"
          description={`${filteredLogs.length} events visible after filters.`}
          flush
          className="min-w-0"
        >
          <div className="overflow-x-auto">
          <Table className="min-w-[980px]">
            <TableHeader>
              <TableRow>
                <TableHead className="px-5 py-3">Time</TableHead>
                <TableHead className="px-5 py-3">Actor</TableHead>
                <TableHead className="px-5 py-3">Action</TableHead>
                <TableHead className="px-5 py-3">Resource</TableHead>
                <TableHead className="px-5 py-3">Status</TableHead>
                <TableHead className="px-5 py-3 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredLogs.length === 0 ? <TableRow><TableCell colSpan={6} className="py-16 text-center text-muted-foreground">No audit logs found.</TableCell></TableRow> : filteredLogs.map((log) => (
                <TableRow key={log.id}>
                  <TableCell className="px-5 py-3"><p className="font-medium">{formatDate(log.timestamp)}</p><p className="text-xs text-muted-foreground">{log.category}</p></TableCell>
                  <TableCell className="px-5 py-3"><p className="font-semibold">{log.user.name}</p><p className="text-xs text-muted-foreground">{log.user.role} - {log.user.email}</p></TableCell>
                  <TableCell className="px-5 py-3"><p className="font-mono text-xs">{log.action}</p><p className="text-xs text-muted-foreground">{log.details}</p></TableCell>
                  <TableCell className="px-5 py-3"><p>{log.resource}</p><p className="text-xs text-muted-foreground">{log.resourceId || "No entity id"}</p></TableCell>
                  <TableCell className="px-5 py-3"><DashboardStatusBadge status={log.status} /></TableCell>
                  <TableCell className="px-5 py-3 text-right"><button onClick={() => setSelectedLog(log)} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted"><Eye className="size-3" />View</button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
        </SectionCard>

        <div className="flex min-w-0 flex-col gap-6">
          <SectionCard title="Categories" description="Event volume grouped by audit category." leadIcon={<Shield className="size-4" />}>
            <DashboardDefinitionList items={Object.entries(payload.stats.categories).map(([name, count]) => ({ label: name, value: String(count), mono: true }))} />
          </SectionCard>
          <SectionCard title="Top Actors" description="Most active users in the selected period.">
            <DashboardDefinitionList items={payload.stats.topUsers.map((item) => ({ label: item.name, value: String(item.count), mono: true }))} />
          </SectionCard>
        </div>
      </div>

      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <Card className="max-h-[90vh] w-full max-w-3xl overflow-y-auto p-4 sm:p-6">
            <CardHeader className="flex flex-row items-start justify-between gap-4 pb-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Audit detail</p>
                <CardTitle className="mt-1 text-xl font-semibold">{selectedLog.action}</CardTitle>
                <p className="mt-1 text-sm text-muted-foreground">{formatDate(selectedLog.timestamp)}</p>
              </div>
              <button onClick={() => setSelectedLog(null)} className="rounded-lg border border-border p-2 hover:bg-muted"><X className="size-4" /></button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-6 md:grid-cols-2">
                <DashboardDefinitionList items={[
                  { label: "Actor", value: `${selectedLog.user.name} (${selectedLog.user.role})` },
                  { label: "Email", value: selectedLog.user.email },
                  { label: "Resource", value: selectedLog.resource },
                  { label: "Entity ID", value: selectedLog.resourceId || "Not set", mono: true },
                ]} />
                <DashboardDefinitionList items={[
                  { label: "Status", value: <DashboardStatusBadge status={selectedLog.status} /> },
                  { label: "Category", value: selectedLog.category },
                  { label: "IP Address", value: selectedLog.ipAddress, mono: true },
                  { label: "User Agent", value: selectedLog.userAgent },
                ]} />
              </div>
              <SectionCard title="Details">
                <p className="text-sm text-muted-foreground">{selectedLog.details}</p>
              </SectionCard>
              <SectionCard title="Metadata">
                <pre className="max-h-72 overflow-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-100">{JSON.stringify(selectedLog.metadata || {}, null, 2)}</pre>
              </SectionCard>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
