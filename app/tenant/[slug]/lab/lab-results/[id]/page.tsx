"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { withTenantPrefix } from "@/lib/tenant-routing";
import { ArrowLeft, Download, FileText, Loader2 } from "lucide-react";
import { PageHeader, SectionCard, StatusPill } from "@/components/ui";
import { DashboardDefinitionList } from "@/components/zyraos-dashboard";

function parseResultData(raw: any, fileUrl?: string | null) {
  const payload = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const values = payload.values && typeof payload.values === "object" ? payload.values : payload;
  return {
    summary: String(payload.summary || "Lab Result"),
    status: String(payload.status || "pending_review"),
    flag: String(payload.flag || "normal"),
    notes: payload.notes ? String(payload.notes) : null,
    values,
    fileUrl: fileUrl || null,
  };
}

function statusTone(status?: string) {
  const value = String(status || "").toLowerCase();
  if (value === "approved" || value === "accepted" || value === "reviewed") return "success" as const;
  if (value === "pending_review") return "info" as const;
  if (value === "pending") return "warning" as const;
  return "neutral" as const;
}

export default function LabResultDetailPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const id = params?.id as string;
  const hostname = typeof window !== "undefined" ? window.location.hostname : null;
  const path = (value: string) => withTenantPrefix(value, slug, hostname);
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      setLoading(true);
      const res = await fetch(`/api/lab/results/${id}`, { cache: "no-store" });
      const payload = res.ok ? await res.json() : null;
      setResult(payload ? { ...payload, parsed: parseResultData(payload.resultData, payload.fileUrl) } : null);
      setLoading(false);
    })();
  }, [id]);

  if (loading) return <div className="flex min-h-[50vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (!result) return (
    <div className="flex flex-col gap-6">
      <Link href={path("/lab/lab-results")} className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition hover:text-primary"><ArrowLeft className="h-4 w-4" />Back to results</Link>
      <PageHeader eyebrow="Laboratory Results" title="Result not found" subtitle="The requested result is not available in this workspace." className="mb-0" />
    </div>
  );

  const entries: Array<[string, unknown]> = Array.isArray(result.parsed.values)
    ? result.parsed.values.map((value: any, index: number) => [value?.name || `Value ${index + 1}`, value?.value || "-"])
    : Object.entries(result.parsed.values || {}) as Array<[string, unknown]>;

  return (
    <div className="flex flex-col gap-6">
      <Link href={path("/lab/lab-results")} className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition hover:text-primary"><ArrowLeft className="h-4 w-4" />Back to results</Link>
      <PageHeader
        eyebrow="Result Detail"
        title={result.parsed.summary || "Lab Result"}
        subtitle={`Created ${new Date(result.createdAt).toLocaleString()}`}
        className="mb-0"
        actions={result.fileUrl ? (
          <a href={result.fileUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground transition hover:bg-muted"><Download className="h-4 w-4" />Open attachment</a>
        ) : undefined}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Review Status" description="Current result state and review flag." leadIcon={<FileText className="h-4 w-4" />}>
          <DashboardDefinitionList items={[
            { label: "Status", value: <StatusPill tone={statusTone(result.parsed.status)} withDot>{String(result.parsed.status || "pending_review").replace(/_/g, " ")}</StatusPill> },
            { label: "Flag", value: <StatusPill tone={result.parsed.flag === "normal" ? "success" : "warning"} withDot>{result.parsed.flag || "normal"}</StatusPill> },
          ]} />
        </SectionCard>
        <SectionCard title="Notes" description="Captured context for this result.">
          <p className="text-sm text-muted-foreground">{result.parsed.notes || "No notes captured."}</p>
        </SectionCard>
      </div>

      <SectionCard title="Findings" description="Structured values saved with this result." leadIcon={<FileText className="h-4 w-4" />}>
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">No structured values saved.</p>
        ) : (
          <DashboardDefinitionList items={entries.map(([key, value]) => ({ label: key, value: String(value), mono: true }))} />
        )}
      </SectionCard>
    </div>
  );
}
