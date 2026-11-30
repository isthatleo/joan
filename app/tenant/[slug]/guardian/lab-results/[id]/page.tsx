"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { CalendarDays, Download, FlaskConical, ShieldCheck } from "lucide-react";
import { PageHeader, SectionCard, StatCard } from "@/components/ui";
import { DashboardDefinitionList } from "@/components/zyraos-dashboard";

type Result = { id: string; childName: string; testName: string; testCode?: string | null; category: string; status: string; orderedAt?: string | null; completedAt?: string | null; provider: string; notes?: string | null; resultData: unknown; patientPortalEligible: boolean };

export default function GuardianLabResultDetailPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const id = params?.id as string;
  const [result, setResult] = useState<Result | null>(null);
  useEffect(() => { fetch(`/api/tenant/${slug}/guardian/lab-results/${id}`, { cache: "no-store", credentials: "include" }).then((res) => res.json()).then(setResult); }, [id, slug]);
  const findings = useMemo(() => Array.isArray(result?.resultData) ? result?.resultData : [], [result?.resultData]);
  if (!result) return <div className="flex min-h-64 items-center justify-center rounded-2xl border border-border bg-card text-sm text-muted-foreground">Loading result details...</div>;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Result Record"
        title={result.testName}
        subtitle="Review the test record, findings, and release status for this result."
        actions={
          <button
            onClick={() => window.open(`/api/tenant/${slug}/guardian/lab-results/${id}/download`, "_blank", "noopener,noreferrer")}
            disabled={!result.patientPortalEligible}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Download e-stamped result
          </button>
        }
      />

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard title="Status" value={result.status} icon={FlaskConical} tone="info" />
        <StatCard title="Category" value={result.category} icon={FlaskConical} tone="primary" />
        <StatCard title="Ordered" value={result.orderedAt ? new Date(result.orderedAt).toLocaleString() : "-"} icon={CalendarDays} tone="neutral" />
        <StatCard title="Completed" value={result.completedAt ? new Date(result.completedAt).toLocaleString() : "Pending"} icon={ShieldCheck} tone="success" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <SectionCard title="Findings" description="Structured findings attached to this test record" leadIcon={<FlaskConical className="h-4 w-4" />}>
          <pre className="overflow-x-auto rounded-xl border border-border bg-background p-4 text-sm text-muted-foreground">{JSON.stringify(findings.length ? findings : result.resultData || {}, null, 2)}</pre>
        </SectionCard>

        <div className="flex flex-col gap-6">
          <SectionCard title="Record details" description="Metadata and release state" leadIcon={<ShieldCheck className="h-4 w-4" />}>
            <DashboardDefinitionList items={[
              { label: "Test code", value: result.testCode || "-" },
              { label: "Provider", value: result.provider },
              { label: "Release", value: result.patientPortalEligible ? "Released to guardian" : "Awaiting payment clearance" },
              { label: "Notes", value: result.notes || "No additional notes attached." },
            ]} />
          </SectionCard>

          <SectionCard title="Actions" description="Continue from this result" leadIcon={<Download className="h-4 w-4" />}>
            <div className="space-y-3">
              <Link href={`/tenant/${slug}/guardian/alerts`} className="flex w-full items-center justify-center rounded-lg border border-border px-4 py-3 text-sm font-medium text-foreground transition hover:bg-muted">Open alerts</Link>
              <Link href={`/tenant/${slug}/guardian/lab-results`} className="flex w-full items-center justify-center rounded-lg border border-border px-4 py-3 text-sm font-medium text-foreground transition hover:bg-muted">Back to lab results</Link>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
