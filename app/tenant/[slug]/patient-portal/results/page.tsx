"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Download, Microscope, RefreshCw, Search } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

type LabResultsData = {
  results: Array<{
    id: string;
    orderId: string;
    testName: string;
    category: string;
    status: string;
    orderedAt?: string | null;
    completedAt?: string | null;
    provider: string;
    notes?: string | null;
    resultData: any;
    patientPortalEligible: boolean;
  }>;
  categories: Array<{ id: string; name: string; count: number }>;
  summary: { total: number; payable: number; ready: number };
};

const RESULT_TONES: Record<string, "success" | "warning" | "info" | "destructive" | "neutral"> = {
  completed: "success",
  ready: "success",
  pending: "warning",
  payable: "warning",
  cancelled: "destructive",
};

export default function PatientLabResultsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [data, setData] = useState<LabResultsData | null>(null);
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function loadData(showSpinner = true) {
    if (showSpinner) setRefreshing(true);
    try {
      const response = await fetch(`/api/tenant/${slug}/patient/lab-results`, { cache: "no-store", credentials: "include" });
      if (!response.ok) throw new Error("Failed to load lab results");
      setData(await response.json());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [slug]);

  const results = useMemo(() => {
    const all = data?.results || [];
    return all.filter((item) => {
      const matchesCategory = category === "all" || item.category === category;
      const matchesSearch = !search || [item.testName, item.provider, item.category].join(" ").toLowerCase().includes(search.toLowerCase());
      return matchesCategory && matchesSearch;
    });
  }, [category, data?.results, search]);

  async function downloadResult(id: string) {
    window.open(`/api/tenant/${slug}/patient/lab-results/${id}/download`, "_blank", "noopener,noreferrer");
  }

  const selected = results.find((item) => item.id === selectedId) || null;

  if (loading || !data) {
    return <div className="flex min-h-64 items-center justify-center rounded-2xl border border-border bg-card text-sm text-muted-foreground">Loading lab results...</div>;
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Lab Results"
        title="Paid-result access and downloads"
        subtitle="Each lab result remains separate and becomes downloadable after payment clearance."
        actions={
          <button onClick={() => loadData()} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90">
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard title="All results" value={data.summary.total} icon={Microscope} tone="primary" />
        <StatCard title="Ready to download" value={data.summary.ready} icon={Download} tone="success" />
        <StatCard title="Awaiting payment" value={data.summary.payable} icon={RefreshCw} tone="warning" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[0.9fr_2fr]">
        <div className="space-y-4">
          <SectionCard title="Find a test" contentClassName="p-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search tests" className="w-full rounded-xl border border-border bg-background py-2 pl-10 pr-3 text-sm text-foreground" />
            </div>
          </SectionCard>
          <SectionCard title="Categories">
            <div className="space-y-2">
              {data.categories.map((item) => (
                <button key={item.id} onClick={() => setCategory(item.id)} className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm transition ${category === item.id ? "bg-primary text-primary-foreground" : "bg-background text-foreground hover:bg-muted"}`}>
                  <span>{item.name}</span>
                  <span className="tabular-nums">{item.count}</span>
                </button>
              ))}
            </div>
          </SectionCard>
        </div>

        <div className="space-y-4">
          {results.map((result) => (
            <SectionCard key={result.id} contentClassName="p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-3">
                    <div className="rounded-lg bg-primary-soft p-3 text-primary-soft-foreground">
                      <Microscope className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-lg font-semibold text-foreground">{result.testName}</h2>
                      <p className="text-sm text-muted-foreground">{result.provider} | {result.category}</p>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-2 text-sm text-muted-foreground md:grid-cols-2">
                    <p><span className="font-medium text-foreground">Ordered:</span> {result.orderedAt ? new Date(result.orderedAt).toLocaleString() : "-"}</p>
                    <p><span className="font-medium text-foreground">Completed:</span> {result.completedAt ? new Date(result.completedAt).toLocaleString() : "Pending"}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill tone={RESULT_TONES[result.status] || "neutral"} withDot className="capitalize">{result.status}</StatusPill>
                  <Link href={`/tenant/${slug}/patient-portal/results/${result.id}`} className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-foreground transition hover:bg-muted">Details</Link>
                  <button onClick={() => setSelectedId(result.id)} className="rounded-lg border border-border px-3 py-2 text-xs font-medium text-foreground transition hover:bg-muted">Preview</button>
                  <button onClick={() => downloadResult(result.id)} disabled={!result.patientPortalEligible} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50">
                    <Download className="h-4 w-4" />
                    Download e-stamp
                  </button>
                </div>
              </div>
              {!result.patientPortalEligible ? <p className="mt-3 text-sm text-warning-soft-foreground">Payment clearance is required before full result download.</p> : null}
            </SectionCard>
          ))}
          {results.length === 0 ? <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">No lab results match this view.</div> : null}
        </div>
      </div>

      {selected ? (
        <SectionCard title={selected.testName} description="Structured findings preview">
          <div className="rounded-xl border border-border bg-background p-4 text-sm text-muted-foreground">
            <pre className="whitespace-pre-wrap break-words">{JSON.stringify(selected.resultData || { message: "No structured findings uploaded yet." }, null, 2)}</pre>
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}
