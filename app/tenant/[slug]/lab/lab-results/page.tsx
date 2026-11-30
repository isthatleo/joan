"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { withTenantPrefix } from "@/lib/tenant-routing";
import { ArrowLeft, Download, FileText, Loader2, RefreshCw, Search } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

function resultTone(status?: string) {
  const value = String(status || "").toLowerCase();
  if (value === "approved" || value === "accepted") return "success" as const;
  if (value === "reviewed" || value === "pending_review") return "info" as const;
  if (value === "pending") return "warning" as const;
  return "neutral" as const;
}

export default function LabResultsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const hostname = typeof window !== "undefined" ? window.location.hostname : null;
  const path = (value: string) => withTenantPrefix(value, slug, hostname);
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const load = async (soft = false) => {
    soft ? setRefreshing(true) : setLoading(true);
    try {
      const res = await fetch(`/api/lab/results?slug=${slug}&limit=200`, { cache: "no-store" });
      const payload = res.ok ? await res.json() : { results: [] };
      setResults(Array.isArray(payload?.results) ? payload.results : []);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { load(); }, [slug]);

  const filtered = useMemo(() => results.filter((result) => {
    const q = search.toLowerCase();
    const matchesSearch = String(result.patientName || "").toLowerCase().includes(q) || String(result.testType || "").toLowerCase().includes(q);
    const matchesStatus = statusFilter === "all" || String(result.status || "") === statusFilter;
    return matchesSearch && matchesStatus;
  }), [results, search, statusFilter]);

  const stats = {
    total: results.length,
    pending: results.filter((result) => result.status === "pending").length,
    reviewed: results.filter((result) => result.status === "reviewed" || result.status === "pending_review").length,
    approved: results.filter((result) => result.status === "approved" || result.status === "accepted").length,
  };

  return (
    <div className="flex flex-col gap-6">
      <Link href={path("/lab")} className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition hover:text-primary">
        <ArrowLeft className="h-4 w-4" />Back to dashboard
      </Link>
      <PageHeader
        eyebrow="Laboratory Results"
        title="Results"
        subtitle="View published findings, inspect payloads, and monitor result turnaround."
        className="mb-0"
        actions={
          <button onClick={() => load(true)} className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground transition hover:bg-muted">
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />Refresh
          </button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Total" value={stats.total} icon={FileText} tone="primary" />
        <StatCard title="Pending" value={stats.pending} icon={FileText} tone="warning" />
        <StatCard title="Reviewed" value={stats.reviewed} icon={FileText} tone="info" />
        <StatCard title="Approved" value={stats.approved} icon={FileText} tone="success" />
      </div>

      <SectionCard title="Find results" description="Filter the result register by test or status." leadIcon={<Search className="h-4 w-4" />}>
        <div className="flex flex-col gap-3 md:flex-row">
          <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search patient or test" className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-3 text-sm" /></div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-10 rounded-lg border border-border bg-background px-3 text-sm"><option value="all">All status</option><option value="pending">Pending</option><option value="pending_review">Pending review</option><option value="reviewed">Reviewed</option><option value="approved">Approved</option></select>
        </div>
      </SectionCard>

      <SectionCard title="Result Register" description="Published results and available attachments." flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-[0.2em] text-muted-foreground"><tr><th className="px-4 py-3">Test</th><th className="px-4 py-3">Patient</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Uploaded</th><th className="px-4 py-3">Actions</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={5} className="px-4 py-10 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" /></td></tr> : filtered.length === 0 ? <tr><td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">No lab results found.</td></tr> : filtered.map((result) => (
                <tr key={result.id} className="border-t border-border">
                  <td className="px-4 py-3"><p className="font-medium text-foreground">{result.testType}</p></td>
                  <td className="px-4 py-3"><p className="font-medium text-foreground">{result.patientName}</p></td>
                  <td className="px-4 py-3"><StatusPill tone={resultTone(result.status)} withDot>{String(result.status || "pending").replace(/_/g, " ")}</StatusPill></td>
                  <td className="px-4 py-3 text-foreground">{new Date(result.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3"><div className="flex flex-wrap gap-2"><Link href={path(`/lab/lab-results/${result.id}`)} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted">View</Link>{result.fileUrl && <a href={result.fileUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"><Download className="h-3.5 w-3.5" />File</a>}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
