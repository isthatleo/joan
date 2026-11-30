"use client";

import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, FileText, FlaskConical, HeartPulse, Pill, Printer, ShieldAlert, UserRound } from "lucide-react";
import { KPICard, PageHeader, SectionCard, StatusPill } from "@/components/ui";
import { exportElementAsPdf, exportElementAsPng } from "@/lib/export/page-export";

type Tone = "neutral" | "success" | "warning" | "info" | "destructive" | "primary";

function formatDateTime(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function formatDate(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function timelineTone(type?: string | null): Tone {
  switch (type) {
    case "visit":
      return "info";
    case "appointment":
      return "primary";
    case "prescription":
      return "success";
    case "lab_order":
    case "lab_result":
      return "warning";
    default:
      return "neutral";
  }
}

function statusTone(value?: string | null): Tone {
  const normalized = String(value ?? "").toLowerCase();
  if (["active", "completed", "normal", "negative", "routine", "success"].includes(normalized)) return "success";
  if (["pending", "waiting", "called", "in-progress", "abnormal", "attention", "urgent"].includes(normalized)) return "warning";
  if (["cancelled", "no-show", "critical", "high", "low", "positive", "destructive"].includes(normalized)) return "destructive";
  if (["scheduled", "info", "visit", "appointment"].includes(normalized)) return "info";
  return "neutral";
}

export default function PatientHistoryDetailsPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const exportRef = useRef<HTMLDivElement | null>(null);
  const id = String(params?.id || "");
  const action = searchParams.get("action");

  const { data, isLoading, isError } = useQuery({
    queryKey: ["doctor-patient-history-detail", id],
    queryFn: async () => {
      const response = await fetch(`/api/doctor/patient-history/${id}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Failed to load patient history");
      return payload;
    },
    enabled: Boolean(id),
  });

  useEffect(() => {
    if (!data || !exportRef.current || !action) return;
    const run = async () => {
      if (action === "print") {
        window.print();
      } else if (action === "pdf") {
        await exportElementAsPdf(exportRef.current!, "patient-history.pdf");
      } else if (action === "png") {
        await exportElementAsPng(exportRef.current!, "patient-history.png");
      }
    };
    void run();
  }, [action, data]);

  const latestTimeline = useMemo(() => (data?.timeline ?? []).slice(0, 12), [data]);
  const prescriptions = data?.prescriptions ?? [];
  const labOrders = data?.labOrders ?? [];
  const labResults = data?.labResults ?? [];
  const diagnoses = data?.diagnoses ?? [];
  const vitals = data?.vitals ?? [];

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="HISTORY / PATIENT PANEL"
          title="Patient History"
          subtitle="Longitudinal clinical record, timelines, and export workspace."
          className="mb-0"
        />
        <SectionCard title="Loading" description="Retrieving the selected history record.">
          <div className="rounded-xl border border-dashed border-border bg-background/60 px-4 py-8 text-center text-sm text-muted-foreground">
            Loading patient history...
          </div>
        </SectionCard>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="HISTORY / PATIENT PANEL"
          title="Patient History"
          subtitle="Longitudinal clinical record, timelines, and export workspace."
          className="mb-0"
        />
        <SectionCard title="Unable to Load" description="The selected history record is unavailable.">
          <div className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-8 text-center text-sm text-destructive">
            Failed to load patient history.
          </div>
        </SectionCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="HISTORY / PATIENT PANEL"
        title="Patient History"
        subtitle="Longitudinal clinical record, timelines, and export workspace."
        className="mb-0"
        actions={
          <div className="flex flex-wrap justify-end gap-2">
            <Link href="/analytics/my-patients" className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/40">
              <ArrowLeft className="h-4 w-4" />
              Back to Panel
            </Link>
            <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/40">
              <Printer className="h-4 w-4" />
              Print
            </button>
            <button onClick={() => exportRef.current && exportElementAsPdf(exportRef.current, "patient-history.pdf")} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/40">
              <FileText className="h-4 w-4" />
              PDF
            </button>
            <button onClick={() => exportRef.current && exportElementAsPng(exportRef.current, "patient-history.png")} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/40">
              <Download className="h-4 w-4" />
              PNG
            </button>
          </div>
        }
      />

      <div ref={exportRef} className="flex flex-col gap-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-6">
          <KPICard title="Visits" value={data.summary.totalVisits} icon={UserRound} tone="info" />
          <KPICard title="Appointments" value={data.summary.totalAppointments} icon={HeartPulse} tone="primary" />
          <KPICard title="Prescriptions" value={data.summary.totalPrescriptions} icon={Pill} tone="success" />
          <KPICard title="Lab Orders" value={data.summary.totalLabOrders} icon={FlaskConical} tone="warning" />
          <KPICard title="Conditions" value={data.summary.conditions} icon={FileText} tone="destructive" />
          <KPICard title="Allergies" value={data.summary.allergies} icon={ShieldAlert} tone="info" />
        </div>

        <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <SectionCard title="Clinical Timeline" description="Latest 12 recorded events." flush>
            <div className="border-t border-border p-5">
              {latestTimeline.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
                  No timeline events recorded.
                </div>
              ) : (
                <div className="space-y-3">
                  {latestTimeline.map((item: any) => (
                    <div key={`${item.type}-${item.id}`} className="rounded-xl border border-border bg-background/60 p-4">
                      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-medium text-foreground">{item.title}</p>
                            <StatusPill tone={timelineTone(item.type)} className="capitalize">
                              {String(item.type || "record").replaceAll("_", " ")}
                            </StatusPill>
                          </div>
                          <p className="mt-1 text-sm text-muted-foreground">{item.description}</p>
                          {item.meta?.diagnoses?.length > 0 && (
                            <p className="mt-2 text-xs text-muted-foreground">Diagnoses: {item.meta.diagnoses.join(", ")}</p>
                          )}
                          {item.meta?.notes && <p className="mt-2 text-xs text-muted-foreground">Notes: {String(item.meta.notes)}</p>}
                        </div>
                        <div className="text-right text-xs text-muted-foreground tabular-nums">
                          <p>{formatDateTime(item.date)}</p>
                          {item.status && <p className="capitalize">{item.status}</p>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </SectionCard>

          <div className="flex flex-col gap-6">
            <SectionCard title="Patient Summary" description="Registered record details.">
              <dl className="space-y-3 text-sm">
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Date of birth</dt>
                  <dd className="text-right text-foreground tabular-nums">{formatDate(data.patient.dob)}</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Gender</dt>
                  <dd className="text-right text-foreground capitalize">{data.patient.gender || "Not set"}</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Status</dt>
                  <dd className="text-right">
                    <StatusPill tone={statusTone(data.patient.status)} withDot className="capitalize">
                      {data.patient.status || "active"}
                    </StatusPill>
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Address</dt>
                  <dd className="max-w-[60%] text-right text-foreground">{data.patient.address || "Not set"}</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Latest activity</dt>
                  <dd className="text-right text-foreground tabular-nums">{formatDateTime(data.summary.latestActivityAt)}</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Active prescriptions</dt>
                  <dd className="text-right text-foreground tabular-nums">{data.summary.activePrescriptions}</dd>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <dt className="text-muted-foreground">Pending lab orders</dt>
                  <dd className="text-right text-foreground tabular-nums">{data.summary.pendingLabOrders}</dd>
                </div>
              </dl>
            </SectionCard>

            <SectionCard title="Conditions and Allergies" description="Recorded clinical flags.">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <p className="font-medium text-foreground">Conditions</p>
                  <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                    {(data.conditions ?? []).length === 0 ? (
                      <li>No recorded conditions.</li>
                    ) : (
                      data.conditions.map((item: any) => <li key={item.id}>- {item.condition}</li>)
                    )}
                  </ul>
                </div>
                <div>
                  <p className="font-medium text-foreground">Allergies</p>
                  <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
                    {(data.allergies ?? []).length === 0 ? (
                      <li>No recorded allergies.</li>
                    ) : (
                      data.allergies.map((item: any) => <li key={item.id}>- {item.allergy}</li>)
                    )}
                  </ul>
                </div>
              </div>
            </SectionCard>
          </div>
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <SectionCard
            title="Medication History"
            description={`${prescriptions.length} prescription(s)`}
            flush
          >
            <div className="border-t border-border p-5">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40">
                    <tr>
                      <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Medication</th>
                      <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Dose / Schedule</th>
                      <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Status</th>
                      <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Prescribed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {prescriptions.length === 0 ? (
                      <tr className="border-t border-border">
                        <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">No prescriptions recorded yet.</td>
                      </tr>
                    ) : (
                      prescriptions.map((item: any) => (
                        <tr key={item.id} className="border-t border-border">
                          <td className="px-3 py-2 text-foreground">{item.medication || "Medication"}</td>
                          <td className="px-3 py-2 text-muted-foreground tabular-nums">{[item.dosage, item.frequency, item.duration].filter(Boolean).join(" · ") || "-"}</td>
                          <td className="px-3 py-2">
                            <StatusPill tone={statusTone(item.status)} withDot className="capitalize">
                              {item.status || "active"}
                            </StatusPill>
                          </td>
                          <td className="px-3 py-2 text-muted-foreground tabular-nums">{formatDateTime(item.prescribedAt)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Lab History"
            description={`${labOrders.length} order(s)`}
            flush
          >
            <div className="border-t border-border p-5">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/40">
                    <tr>
                      <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Test</th>
                      <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Category</th>
                      <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Status</th>
                      <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Ordered</th>
                    </tr>
                  </thead>
                  <tbody>
                    {labOrders.length === 0 ? (
                      <tr className="border-t border-border">
                        <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">No lab orders recorded yet.</td>
                      </tr>
                    ) : (
                      labOrders.map((item: any) => (
                        <tr key={item.id} className="border-t border-border">
                          <td className="px-3 py-2 text-foreground">{item.testName || "Lab order"}</td>
                          <td className="px-3 py-2 text-muted-foreground">{item.category || item.testCode || "-"}</td>
                          <td className="px-3 py-2">
                            <StatusPill tone={statusTone(item.status)} withDot className="capitalize">
                              {item.status || "pending"}
                            </StatusPill>
                          </td>
                          <td className="px-3 py-2 text-muted-foreground tabular-nums">{formatDateTime(item.orderedAt)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </SectionCard>
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <SectionCard
            title="Lab Results"
            description={`${labResults.length} result(s)`}
            flush
          >
            <div className="border-t border-border p-5">
              {labResults.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                  No lab results available for this patient.
                </div>
              ) : (
                <div className="space-y-3">
                  {labResults.map((item: any) => (
                    <div key={item.id} className="rounded-lg border border-border bg-background/60 p-4">
                      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                        <div>
                          <p className="font-medium text-foreground">{item.testName || "Lab result"}</p>
                          <p className="mt-1 text-sm text-muted-foreground">{item.summary || item.parsed?.summary || "Result available"}</p>
                          {item.parsed?.notes && <p className="mt-2 text-xs text-muted-foreground">Notes: {item.parsed.notes}</p>}
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-muted-foreground tabular-nums">{formatDateTime(item.createdAt)}</p>
                          <div className="mt-2 flex justify-end">
                            <StatusPill tone={statusTone(item.flag || item.status)} withDot className="capitalize">
                              {item.flag || item.status || "normal"}
                            </StatusPill>
                          </div>
                        </div>
                      </div>
                      {item.parsed?.values?.length > 0 && (
                        <div className="mt-3 overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead className="bg-muted/40">
                              <tr>
                                <th className="px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Marker</th>
                                <th className="px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Value</th>
                                <th className="px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Range</th>
                                <th className="px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Flag</th>
                              </tr>
                            </thead>
                            <tbody>
                              {item.parsed.values.slice(0, 5).map((value: any, index: number) => (
                                <tr key={`${item.id}-${index}`} className="border-t border-border">
                                  <td className="px-2 py-1.5 text-foreground">{value.label || "-"}</td>
                                  <td className="px-2 py-1.5 text-muted-foreground tabular-nums">{value.value || "-"}</td>
                                  <td className="px-2 py-1.5 text-muted-foreground tabular-nums">{value.referenceRange || "-"}</td>
                                  <td className="px-2 py-1.5">
                                    <StatusPill tone={statusTone(value.flag)} className="capitalize">
                                      {value.flag || "normal"}
                                    </StatusPill>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </SectionCard>

          <div className="flex flex-col gap-6">
            <SectionCard
              title="Diagnoses"
              description={`${diagnoses.length} recorded`}
              flush
            >
              <div className="border-t border-border p-5">
                {diagnoses.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No diagnoses recorded for this patient.</p>
                ) : (
                  <div className="space-y-2">
                    {diagnoses.map((item: any) => (
                      <div key={item.id} className="rounded-lg border border-border bg-background/60 px-3 py-2">
                        <p className="font-medium text-foreground">{item.description || item.code || "Diagnosis"}</p>
                        <p className="mt-1 text-xs text-muted-foreground tabular-nums">{[item.code, formatDateTime(item.createdAt)].filter(Boolean).join(" · ")}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </SectionCard>

            <SectionCard
              title="Recorded Vitals"
              description={`${vitals.length} entry(s)`}
              flush
            >
              <div className="border-t border-border p-5">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40">
                      <tr>
                        <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Blood Pressure</th>
                        <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Heart Rate</th>
                        <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Temperature</th>
                        <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Captured</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vitals.length === 0 ? (
                        <tr className="border-t border-border">
                          <td colSpan={4} className="px-3 py-6 text-center text-muted-foreground">No vitals recorded yet.</td>
                        </tr>
                      ) : (
                        vitals.map((item: any) => (
                          <tr key={item.id} className="border-t border-border">
                            <td className="px-3 py-2 text-foreground tabular-nums">{item.bloodPressure || "-"}</td>
                            <td className="px-3 py-2 text-muted-foreground tabular-nums">{item.heartRate || "-"}</td>
                            <td className="px-3 py-2 text-muted-foreground tabular-nums">{item.temperature || "-"}</td>
                            <td className="px-3 py-2 text-muted-foreground tabular-nums">{formatDateTime(item.createdAt)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </SectionCard>

            <SectionCard
              title="Clinical Summary"
              description="Scope of the aggregated record."
              leadIcon={<ShieldAlert className="h-4 w-4" />}
            >
              <p className="text-sm text-muted-foreground">
                This history aggregates visits, diagnoses, vitals, prescriptions, lab orders, and published results for the current doctor-patient relationship.
              </p>
            </SectionCard>
          </div>
        </div>
      </div>
    </div>
  );
}
