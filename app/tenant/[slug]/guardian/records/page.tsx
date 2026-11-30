"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { FileText } from "lucide-react";
import { PageHeader, SectionCard, StatusPill } from "@/components/ui";

type RecordItem = { id: string; childId: string; childName: string; type: string; title: string; description: string; date?: string | null; details: Record<string, unknown> };
type Payload = { records: RecordItem[]; children: Array<{ id: string; fullName: string }> };

const TYPE_TONES: Record<string, "primary" | "info" | "success" | "warning" | "neutral"> = {
  visit: "info",
  prescription: "success",
  lab: "warning",
};

export default function GuardianRecordsPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const slug = params?.slug as string;
  const [data, setData] = useState<Payload | null>(null);
  const [childId, setChildId] = useState(searchParams.get("childId") || "all");
  const [type, setType] = useState("all");

  useEffect(() => { fetch(`/api/tenant/${slug}/guardian/records`, { cache: "no-store", credentials: "include" }).then((res) => res.json()).then(setData); }, [slug]);
  const records = useMemo(() => (data?.records || []).filter((item) => (childId === "all" || item.childId === childId) && (type === "all" || item.type === type)), [childId, data?.records, type]);
  if (!data) return <div className="flex min-h-64 items-center justify-center rounded-2xl border border-border bg-card text-sm text-muted-foreground">Loading records...</div>;

  const selectClass = "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Health Records"
        title="Cross-child medical timeline"
        subtitle="Review visits, prescriptions, and lab records across linked profiles."
      />

      <SectionCard title="Filters" description="Narrow the record timeline" contentClassName="p-4">
        <div className="grid gap-3 md:grid-cols-2">
          <select value={childId} onChange={(e) => setChildId(e.target.value)} className={selectClass}>
            <option value="all">All children</option>
            {data.children.map((item) => <option key={item.id} value={item.id}>{item.fullName}</option>)}
          </select>
          <select value={type} onChange={(e) => setType(e.target.value)} className={selectClass}>
            <option value="all">All types</option>
            <option value="visit">Visits</option>
            <option value="prescription">Prescriptions</option>
            <option value="lab">Lab</option>
          </select>
        </div>
      </SectionCard>

      <SectionCard title="Record timeline" description={`${records.length} record${records.length === 1 ? "" : "s"} in this view`} leadIcon={<FileText className="h-4 w-4" />}>
        <div className="space-y-3">
          {records.map((item) => (
            <div key={item.id} className="rounded-xl border border-border bg-background p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-foreground">{item.title}</p>
                  <p className="text-sm text-muted-foreground">{item.childName} • {item.type}</p>
                  <p className="mt-2 text-sm text-foreground">{item.description}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill tone={TYPE_TONES[item.type] || "neutral"} className="capitalize">{item.type}</StatusPill>
                  <p className="text-sm text-muted-foreground">{item.date ? new Date(item.date).toLocaleString() : "-"}</p>
                </div>
              </div>
              <pre className="mt-4 overflow-x-auto rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground">{JSON.stringify(item.details, null, 2)}</pre>
            </div>
          ))}
          {records.length === 0 ? <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No records matched the current filters.</p> : null}
        </div>
      </SectionCard>
    </div>
  );
}
