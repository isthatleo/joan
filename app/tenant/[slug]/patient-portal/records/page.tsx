"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Download, Eye, FileText, RefreshCw, Search } from "lucide-react";
import { PageHeader, SectionCard, StatusPill } from "@/components/ui";

type RecordsData = {
  records: Array<{ id: string; type: string; title: string; description: string; provider: string; date: string | null; status: string; category: string; notes?: string | null }>;
  categories: Array<{ id: string; name: string; count: number }>;
};

const RECORD_TONES: Record<string, "success" | "warning" | "info" | "destructive" | "neutral"> = {
  active: "info",
  final: "success",
  pending: "warning",
  cancelled: "destructive",
};

export default function HealthRecordsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [data, setData] = useState<RecordsData | null>(null);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<RecordsData["records"][number] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function loadData(showSpinner = true) {
    if (showSpinner) setRefreshing(true);
    try {
      const response = await fetch(`/api/tenant/${slug}/patient/records`, { cache: "no-store", credentials: "include" });
      if (!response.ok) throw new Error("Failed to load records");
      setData(await response.json());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [slug]);

  const filtered = useMemo(() => {
    const records = data?.records || [];
    return records.filter((record) => {
      const matchesCategory = selectedCategory === "all" || record.category === selectedCategory;
      const term = search.toLowerCase();
      const matchesSearch = !term || [record.title, record.description, record.provider].join(" ").toLowerCase().includes(term);
      return matchesCategory && matchesSearch;
    });
  }, [data?.records, search, selectedCategory]);

  function exportRecords() {
    const blob = new Blob([JSON.stringify(filtered, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `health-records-${slug}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  if (loading || !data) return <div className="flex min-h-64 items-center justify-center rounded-2xl border border-border bg-card text-sm text-muted-foreground">Loading medical records...</div>;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Health Records"
        title="Complete medical record timeline"
        subtitle="Visits, prescriptions, and lab records are aggregated from the hospital system."
        actions={
          <>
            <button onClick={exportRecords} className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted"><Download className="h-4 w-4" />Export</button>
            <button onClick={() => loadData()} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90"><RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />Refresh</button>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-4">
        {data.categories.map((category) => (
          <button key={category.id} onClick={() => setSelectedCategory(category.id)} className={`rounded-2xl border p-4 text-left shadow-sm transition ${selectedCategory === category.id ? "border-primary bg-primary/5" : "border-border bg-card hover:bg-muted"}`}>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{category.name}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">{category.count}</p>
          </button>
        ))}
      </div>

      <SectionCard title="Find a record" description="Filter by category or search the timeline" contentClassName="p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search records" className="w-full rounded-xl border border-border bg-background py-2 pl-10 pr-3 text-sm text-foreground" />
        </div>
      </SectionCard>

      <SectionCard title="Record timeline" description="Clinical records released to your patient portal" flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground"><tr><th className="px-4 py-3">Record</th><th className="px-4 py-3">Provider</th><th className="px-4 py-3">Date</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Action</th></tr></thead>
            <tbody>
              {filtered.map((record) => (
                <tr key={record.id} className="border-b border-border/70 last:border-0">
                  <td className="px-4 py-4">
                    <p className="font-medium text-foreground">{record.title}</p>
                    <p className="text-muted-foreground">{record.description}</p>
                  </td>
                  <td className="px-4 py-4 text-foreground">{record.provider}</td>
                  <td className="px-4 py-4 text-muted-foreground">{record.date ? new Date(record.date).toLocaleString() : "-"}</td>
                  <td className="px-4 py-4"><StatusPill tone={RECORD_TONES[record.status] || "neutral"} withDot className="capitalize">{record.status}</StatusPill></td>
                  <td className="px-4 py-4"><button onClick={() => setSelectedRecord(record)} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-foreground transition hover:bg-muted"><Eye className="h-4 w-4" />View</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {selectedRecord ? (
        <SectionCard contentClassName="p-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-primary-soft p-3 text-primary-soft-foreground"><FileText className="h-5 w-5" /></div>
              <div>
                <h2 className="text-lg font-semibold text-foreground">{selectedRecord.title}</h2>
                <p className="text-sm text-muted-foreground">{selectedRecord.provider}</p>
              </div>
            </div>
            <button onClick={() => setSelectedRecord(null)} className="rounded-lg border border-border px-3 py-2 text-sm text-foreground transition hover:bg-muted">Close</button>
          </div>
          <div className="mt-4 grid gap-3 text-sm text-muted-foreground">
            <p><span className="font-medium text-foreground">Type:</span> {selectedRecord.type}</p>
            <p><span className="font-medium text-foreground">Date:</span> {selectedRecord.date ? new Date(selectedRecord.date).toLocaleString() : "-"}</p>
            <p><span className="font-medium text-foreground">Summary:</span> {selectedRecord.description}</p>
            <p><span className="font-medium text-foreground">Notes:</span> {selectedRecord.notes || "No notes attached"}</p>
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}
