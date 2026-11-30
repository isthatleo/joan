"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { CheckCircle2, Clock3, FlaskConical } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

type Payload = { results: Array<{ id: string; childId: string; childName: string; testName: string; category: string; status: string; orderedAt?: string | null; completedAt?: string | null; patientPortalEligible: boolean }>; children: Array<{ id: string; fullName: string }>; categories: Array<{ id: string; name: string; count: number }>; summary: { total: number; ready: number; payable: number } };

export default function GuardianLabResultsPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const slug = params?.slug as string;
  const [data, setData] = useState<Payload | null>(null);
  const [childId, setChildId] = useState(searchParams.get("childId") || "all");
  useEffect(() => { fetch(`/api/tenant/${slug}/guardian/lab-results`, { cache: "no-store", credentials: "include" }).then((res) => res.json()).then(setData); }, [slug]);
  const results = useMemo(() => (data?.results || []).filter((item) => childId === "all" || item.childId === childId), [childId, data?.results]);
  if (!data) return <div className="flex min-h-64 items-center justify-center rounded-2xl border border-border bg-card text-sm text-muted-foreground">Loading lab results...</div>;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Lab Results"
        title="Child lab results and payment release"
        subtitle="Review test records and release status across linked profiles."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard title="All results" value={data.summary.total} icon={FlaskConical} tone="primary" />
        <StatCard title="Ready" value={data.summary.ready} icon={CheckCircle2} tone="success" />
        <StatCard title="Awaiting payment" value={data.summary.payable} icon={Clock3} tone="warning" />
      </div>

      <SectionCard title="Filters" description="Narrow results by profile" contentClassName="p-4">
        <select value={childId} onChange={(e) => setChildId(e.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground md:max-w-xs">
          <option value="all">All children</option>
          {data.children.map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}
        </select>
      </SectionCard>

      <SectionCard title="Result records" description={`${results.length} result${results.length === 1 ? "" : "s"} in this view`}>
        <div className="space-y-3">
          {results.map((item) => (
            <div key={item.id} className="rounded-xl border border-border bg-background p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{item.testName}</p>
                  <p className="text-sm text-muted-foreground">{item.childName} • {item.category}</p>
                  <p className="mt-2 text-sm text-muted-foreground">Ordered: {item.orderedAt ? new Date(item.orderedAt).toLocaleString() : "-"}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill tone="info" withDot className="capitalize">{item.status}</StatusPill>
                  <Link href={`/tenant/${slug}/guardian/lab-results/${item.id}`} className="rounded-lg border border-border px-3 py-2 text-sm text-foreground transition hover:bg-muted">Details</Link>
                </div>
              </div>
              {!item.patientPortalEligible ? <p className="mt-3 text-sm text-warning-soft-foreground">Payment clearance required before downloading this result.</p> : null}
            </div>
          ))}
          {results.length === 0 ? <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No results matched the selected profile.</p> : null}
        </div>
      </SectionCard>
    </div>
  );
}
