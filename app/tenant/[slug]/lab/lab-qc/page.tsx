"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { withTenantPrefix } from "@/lib/tenant-routing";
import { ArrowLeft, Eye, Loader2, Plus, RefreshCw, Search, ShieldCheck, Trash2 } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";
import { DashboardDefinitionList } from "@/components/zyraos-dashboard";

export default function LabQCPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const hostname = typeof window !== "undefined" ? window.location.hostname : null;
  const path = (value: string) => withTenantPrefix(value, slug, hostname);
  const [records, setRecords] = useState<any[]>([]);
  const [stats, setStats] = useState<any>({ total: 0, pass: 0, fail: 0, review: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selected, setSelected] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ testName: "", result: "", status: "pass", instrument: "", lotNumber: "", notes: "" });

  const load = async (soft = false) => {
    soft ? setRefreshing(true) : setLoading(true);
    try {
      const res = await fetch(`/api/lab/qc?slug=${slug}`, { cache: "no-store" });
      const payload = res.ok ? await res.json() : { records: [], stats: {} };
      setRecords(Array.isArray(payload?.records) ? payload.records : []);
      setStats(payload?.stats || {});
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { load(); }, [slug]);

  const filtered = useMemo(() => records.filter((record) => {
    const q = search.toLowerCase();
    const matchesSearch = String(record.testName || "").toLowerCase().includes(q) || String(record.instrument || "").toLowerCase().includes(q);
    const matchesStatus = statusFilter === "all" || String(record.status || "") === statusFilter;
    return matchesSearch && matchesStatus;
  }), [records, search, statusFilter]);

  const saveRecord = async () => {
    const res = await fetch(`/api/lab/qc`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, slug }) });
    if (res.ok) { setOpen(false); setForm({ testName: "", result: "", status: "pass", instrument: "", lotNumber: "", notes: "" }); await load(true); }
  };
  const deleteRecord = async (id: string) => { const res = await fetch(`/api/lab/qc/${id}?slug=${slug}`, { method: "DELETE" }); if (res.ok) await load(true); };

  return (
    <div className="flex flex-col gap-6">
      <Link href={path("/lab")} className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition hover:text-primary">
        <ArrowLeft className="h-4 w-4" />Back to dashboard
      </Link>
      <PageHeader
        eyebrow="Laboratory Quality"
        title="Quality Control"
        subtitle="QC register, review visibility, and audit-ready record handling."
        className="mb-0"
        actions={
          <>
            <button onClick={() => load(true)} className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground transition hover:bg-muted">
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />Refresh
            </button>
            <button onClick={() => setOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90">
              <Plus className="h-4 w-4" />New QC Test
            </button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Total" value={stats.total || 0} icon={ShieldCheck} tone="primary" />
        <StatCard title="Pass" value={stats.pass || 0} icon={ShieldCheck} tone="success" />
        <StatCard title="Fail" value={stats.fail || 0} icon={ShieldCheck} tone="destructive" />
        <StatCard title="Review" value={stats.review || 0} icon={ShieldCheck} tone="warning" />
      </div>

      <SectionCard title="Find QC records" description="Filter by test name, instrument, or outcome." leadIcon={<Search className="h-4 w-4" />}>
        <div className="flex flex-col gap-3 md:flex-row">
          <div className="relative flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search QC tests" className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-3 text-sm" /></div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-10 rounded-lg border border-border bg-background px-3 text-sm"><option value="all">All status</option><option value="pass">Pass</option><option value="fail">Fail</option><option value="review">Review</option></select>
        </div>
      </SectionCard>

      <SectionCard title="QC Register" description="Recorded checks and review outcomes." flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs uppercase tracking-[0.2em] text-muted-foreground"><tr><th className="px-4 py-3">Test</th><th className="px-4 py-3">Instrument</th><th className="px-4 py-3">Result</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Recorded by</th><th className="px-4 py-3">Actions</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center"><Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" /></td></tr> : filtered.length === 0 ? <tr><td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">No QC records found.</td></tr> : filtered.map((record) => (
                <tr key={record.id} className="border-t border-border">
                  <td className="px-4 py-3"><p className="font-medium text-foreground">{record.testName}</p><p className="text-xs text-muted-foreground">{new Date(record.date).toLocaleString()}</p></td>
                  <td className="px-4 py-3 text-foreground">{record.instrument || "General"}</td>
                  <td className="px-4 py-3 text-foreground">{record.result}</td>
                  <td className="px-4 py-3"><StatusPill tone={record.status === "pass" ? "success" : record.status === "fail" ? "destructive" : "warning"} withDot>{record.status}</StatusPill></td>
                  <td className="px-4 py-3 text-foreground">{record.recordedBy}</td>
                  <td className="px-4 py-3"><div className="flex flex-wrap gap-2"><button onClick={() => setSelected(record)} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"><Eye className="h-3.5 w-3.5" />View</button><button onClick={() => deleteRecord(record.id)} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20"><Trash2 className="h-3.5 w-3.5" />Delete</button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg">
            <SectionCard title="QC Details" description="Recorded check and review notes." leadIcon={<ShieldCheck className="h-4 w-4" />}>
              <DashboardDefinitionList items={[
                { label: "Test", value: selected.testName },
                { label: "Result", value: selected.result },
                { label: "Instrument", value: selected.instrument || "General" },
                { label: "Lot", value: selected.lotNumber || "-" },
                { label: "Notes", value: selected.notes || "-" },
              ]} />
              <div className="mt-6 flex justify-end"><button onClick={() => setSelected(null)} className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted">Close</button></div>
            </SectionCard>
          </div>
        </div>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl">
            <SectionCard title="Create QC record" description="Log a new quality control check.">
              <div className="grid gap-4 md:grid-cols-2">
                <input value={form.testName} onChange={(e) => setForm({ ...form, testName: e.target.value })} placeholder="Test name" className="h-10 rounded-lg border border-border bg-background px-3 text-sm" />
                <input value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })} placeholder="Result value" className="h-10 rounded-lg border border-border bg-background px-3 text-sm" />
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="h-10 rounded-lg border border-border bg-background px-3 text-sm"><option value="pass">Pass</option><option value="fail">Fail</option><option value="review">Review</option></select>
                <input value={form.instrument} onChange={(e) => setForm({ ...form, instrument: e.target.value })} placeholder="Instrument" className="h-10 rounded-lg border border-border bg-background px-3 text-sm" />
                <input value={form.lotNumber} onChange={(e) => setForm({ ...form, lotNumber: e.target.value })} placeholder="Lot number" className="h-10 rounded-lg border border-border bg-background px-3 text-sm md:col-span-2" />
                <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Notes" className="min-h-[100px] rounded-lg border border-border bg-background px-3 py-2 text-sm md:col-span-2" />
              </div>
              <div className="mt-6 flex justify-end gap-3">
                <button onClick={() => setOpen(false)} className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted">Cancel</button>
                <button onClick={saveRecord} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Save</button>
              </div>
            </SectionCard>
          </div>
        </div>
      )}
    </div>
  );
}
