"use client";

import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Download, FileText, FlaskConical, HeartPulse, Pill, Printer, ShieldAlert, UserRound } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";
import { DashboardDefinitionList } from "@/components/zyraos-dashboard";
import { exportElementAsPdf, exportElementAsPng } from "@/lib/export/page-export";
import { useTenantPath } from "@/hooks/useTenantPath";

function formatDateTime(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function formatDate(value?: string | null) {
  if (!value) return "-";
  return new Date(value).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

function typeTone(type: string): "neutral" | "info" | "primary" | "success" | "warning" {
  switch (type) {
    case "visit": return "info";
    case "appointment": return "primary";
    case "prescription": return "success";
    case "lab_order":
    case "lab_result": return "warning";
    default: return "neutral";
  }
}

function flagTone(flag?: string | null): "neutral" | "success" | "warning" | "info" | "destructive" {
  const normalized = String(flag || "").toLowerCase();
  if (normalized.includes("critical")) return "destructive";
  if (normalized.includes("high") || normalized.includes("abnormal")) return "warning";
  if (normalized.includes("low")) return "info";
  return normalized ? "success" : "neutral";
}

function recordTone(status?: string | null): "neutral" | "success" | "warning" | "info" | "destructive" {
  const normalized = String(status || "").toLowerCase();
  if (normalized.includes("critical") || normalized.includes("cancel") || normalized.includes("discontinu")) return "destructive";
  if (normalized.includes("pending") || normalized.includes("ordered") || normalized.includes("active")) return "warning";
  if (normalized.includes("completed") || normalized.includes("accepted")) return "success";
  return normalized ? "info" : "neutral";
}

export default function PatientHistoryDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const tenantPath = useTenantPath();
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
      router.replace(tenantPath(`/doctor/analytics/my-patients/${id}`));
    };
    void run();
  }, [action, data, id, router, tenantPath]);

  const latestTimeline = useMemo(() => (data?.timeline ?? []).slice(0, 12), [data]);
  const prescriptions = data?.prescriptions ?? [];
  const labOrders = data?.labOrders ?? [];
  const labResults = data?.labResults ?? [];
  const diagnoses = data?.diagnoses ?? [];
  const vitals = data?.vitals ?? [];
  const unresolvedLabs = labOrders.filter((item: any) => item.status !== "completed").length;
  const flaggedResults = labResults.filter((item: any) => {
    const flag = String(item.flag || item.status || "").toLowerCase();
    return flag.includes("critical") || flag.includes("abnormal") || flag.includes("high") || flag.includes("low");
  }).length;

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="CLINICAL / PATIENT HISTORY"
          title="Patient History"
          subtitle="Loading the longitudinal record..."
          className="mb-0"
        />
        <SectionCard>Loading patient history...</SectionCard>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="CLINICAL / PATIENT HISTORY"
          title="Patient History"
          subtitle="The record could not be displayed."
          className="mb-0"
        />
        <SectionCard className="border-destructive/20 bg-destructive/5 text-sm text-destructive">
          Failed to load patient history.
        </SectionCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="CLINICAL / PATIENT HISTORY"
        title="Patient History"
        subtitle="Longitudinal clinical review with export-ready documentation for the current patient context."
        className="mb-0"
        actions={
          <>
            <Link href={tenantPath("/doctor/analytics/my-patients")} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/40"><ArrowLeft className="h-4 w-4" />Back to Roster</Link>
            <Link href={tenantPath(`/doctor/patients/${id}`)} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/40"><UserRound className="h-4 w-4" />Profile</Link>
            <Link href={tenantPath(`/doctor/appointments/new?patientId=${id}`)} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/40"><HeartPulse className="h-4 w-4" />Book Visit</Link>
            <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/40"><Printer className="h-4 w-4" />Print</button>
            <button onClick={() => exportRef.current && exportElementAsPdf(exportRef.current, "patient-history.pdf")} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/40"><FileText className="h-4 w-4" />PDF</button>
            <button onClick={() => exportRef.current && exportElementAsPng(exportRef.current, "patient-history.png")} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/40"><Download className="h-4 w-4" />PNG</button>
          </>
        }
      />

      <div ref={exportRef} className="flex flex-col gap-6">
        <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <SectionCard
            title="History Overview"
            description="Consolidated patient history for consultation review, follow-up decisions, and export."
          >
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-xl border border-border bg-background/70 p-4">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Latest Activity</p>
                <p className="mt-2 text-lg font-semibold text-foreground">{formatDateTime(data.summary.latestActivityAt)}</p>
              </div>
              <div className="rounded-xl border border-border bg-background/70 p-4">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Pending Labs</p>
                <p className="mt-2 text-lg font-semibold text-foreground">{unresolvedLabs}</p>
              </div>
              <div className="rounded-xl border border-border bg-background/70 p-4">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Flagged Results</p>
                <p className="mt-2 text-lg font-semibold text-foreground">{flaggedResults}</p>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Clinical Guidance"
            description="Use the exportable history to keep escalation, referral, and follow-up decisions aligned."
          >
            <div className="space-y-3 text-sm text-muted-foreground">
              <p className="rounded-lg border border-border bg-background/70 px-4 py-3">
                Review flagged lab findings before renewing medication or closing the encounter.
              </p>
              <p className="rounded-lg border border-border bg-background/70 px-4 py-3">
                Use exported history when escalating to referral, multidisciplinary review, or billing support.
              </p>
              <p className="rounded-lg border border-border bg-background/70 px-4 py-3">
                This view remains the full doctor-facing record for timeline, prescriptions, labs, and vitals.
              </p>
            </div>
          </SectionCard>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-6">
          <StatCard title="Visits" value={data.summary.totalVisits} icon={UserRound} tone="info" />
          <StatCard title="Appointments" value={data.summary.totalAppointments} icon={HeartPulse} tone="primary" />
          <StatCard title="Prescriptions" value={data.summary.totalPrescriptions} icon={Pill} tone="success" />
          <StatCard title="Lab Orders" value={data.summary.totalLabOrders} icon={FlaskConical} tone="warning" />
          <StatCard title="Conditions" value={data.summary.conditions} icon={FileText} tone="destructive" />
          <StatCard title="Allergies" value={data.summary.allergies} icon={ShieldAlert} tone="info" />
        </div>

        <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <SectionCard
            title="Clinical Timeline"
            description="Chronological view of visits, orders, results, and documented interventions."
          >
            <div className="space-y-4">
              {latestTimeline.map((item: any) => (
                <div key={`${item.type}-${item.id}`} className="rounded-xl border border-border p-4">
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-foreground">{item.title}</p>
                        <StatusPill tone={typeTone(item.type)} withDot className="capitalize">{item.type.replaceAll("_", " ")}</StatusPill>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">{item.description}</p>
                      {item.meta?.diagnoses?.length > 0 && (
                        <p className="mt-2 text-xs text-muted-foreground">Diagnoses: {item.meta.diagnoses.join(", ")}</p>
                      )}
                      {item.meta?.notes && <p className="mt-2 text-xs text-muted-foreground">Notes: {String(item.meta.notes)}</p>}
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      <p>{formatDateTime(item.date)}</p>
                      {item.status && <p className="capitalize">{item.status}</p>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </SectionCard>

          <div className="flex flex-col gap-6">
            <SectionCard title="Patient Summary" description="Demographics and current record status for this consultation context.">
              <DashboardDefinitionList
                items={[
                  { label: "Medical record number", value: data.patient.mrn || "-" },
                  { label: "Date of birth", value: formatDate(data.patient.dob) },
                  { label: "Gender", value: data.patient.gender || "Not set" },
                  {
                    label: "Status",
                    value: (
                      <StatusPill tone={(data.patient.status || "active") === "active" ? "success" : "neutral"} withDot className="capitalize">
                        {data.patient.status || "active"}
                      </StatusPill>
                    ),
                  },
                  { label: "Address", value: data.patient.address || "Not set" },
                  { label: "Latest activity", value: formatDateTime(data.summary.latestActivityAt) },
                  { label: "Active prescriptions", value: data.summary.activePrescriptions },
                  { label: "Pending lab orders", value: data.summary.pendingLabOrders },
                ]}
              />
            </SectionCard>

            <SectionCard title="Conditions and Allergies" description="Recorded problem list and safety alerts for bedside review.">
              <div className="space-y-4 text-sm">
                <div>
                  <p className="font-medium text-foreground">Conditions</p>
                  <ul className="mt-2 space-y-1 text-muted-foreground">
                    {(data.conditions ?? []).length === 0 ? <li>No recorded conditions.</li> : data.conditions.map((item: any) => <li key={item.id}>- {item.condition}</li>)}
                  </ul>
                </div>
                <div>
                  <p className="font-medium text-foreground">Allergies</p>
                  <ul className="mt-2 space-y-1 text-muted-foreground">
                    {(data.allergies ?? []).length === 0 ? <li>No recorded allergies.</li> : data.allergies.map((item: any) => <li key={item.id}>- {item.allergy}</li>)}
                  </ul>
                </div>
              </div>
            </SectionCard>
          </div>
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <SectionCard
            title="Medication History"
            description="Prescription lines captured across the patient record."
            actions={<StatusPill tone="neutral">{prescriptions.length} prescription(s)</StatusPill>}
          >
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
                  ) : prescriptions.map((item: any) => (
                    <tr key={item.id} className="border-t border-border">
                      <td className="px-3 py-2 text-foreground">{item.medication || "Medication"}</td>
                      <td className="px-3 py-2 text-muted-foreground">{[item.dosage, item.frequency, item.duration].filter(Boolean).join(" · ") || "-"}</td>
                      <td className="px-3 py-2"><StatusPill tone={recordTone(item.status)} withDot className="capitalize">{item.status || "active"}</StatusPill></td>
                      <td className="px-3 py-2 text-muted-foreground">{formatDateTime(item.prescribedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <SectionCard
            title="Lab History"
            description="Laboratory orders raised during the patient relationship."
            actions={<StatusPill tone="neutral">{labOrders.length} order(s)</StatusPill>}
          >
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
                  ) : labOrders.map((item: any) => (
                    <tr key={item.id} className="border-t border-border">
                      <td className="px-3 py-2 text-foreground">{item.testName || "Lab order"}</td>
                      <td className="px-3 py-2 text-muted-foreground">{item.category || item.testCode || "-"}</td>
                      <td className="px-3 py-2"><StatusPill tone={recordTone(item.status)} withDot className="capitalize">{item.status || "pending"}</StatusPill></td>
                      <td className="px-3 py-2 text-muted-foreground">{formatDateTime(item.orderedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>

        <div className="grid gap-6 xl:grid-cols-2">
          <SectionCard
            title="Lab Results"
            description="Published findings and flagged values available for review."
            actions={<StatusPill tone="neutral">{labResults.length} result(s)</StatusPill>}
          >
            <div className="space-y-3">
              {labResults.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                  No lab results available for this patient.
                </div>
              ) : labResults.map((item: any) => (
                <div key={item.id} className="rounded-lg border border-border p-4">
                  <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                    <div>
                      <p className="font-medium text-foreground">{item.testName || "Lab result"}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{item.summary || item.parsed?.summary || "Result available"}</p>
                      {item.parsed?.notes && <p className="mt-2 text-xs text-muted-foreground">Notes: {item.parsed.notes}</p>}
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-muted-foreground">{formatDateTime(item.createdAt)}</p>
                      <StatusPill tone={flagTone(item.flag || item.status)} withDot className="mt-2 capitalize">{item.flag || item.status || "normal"}</StatusPill>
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
                              <td className="px-2 py-1.5 text-muted-foreground">{value.value || "-"}</td>
                              <td className="px-2 py-1.5 text-muted-foreground">{value.referenceRange || "-"}</td>
                              <td className="px-2 py-1.5 text-foreground capitalize">{value.flag || "normal"}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </SectionCard>

          <div className="flex flex-col gap-6">
            <SectionCard
              title="Diagnoses"
              description="Recorded diagnosis history for longitudinal review."
              actions={<StatusPill tone="neutral">{diagnoses.length} recorded</StatusPill>}
            >
              <div className="space-y-2">
                {diagnoses.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No diagnoses recorded for this patient.</p>
                ) : diagnoses.map((item: any) => (
                  <div key={item.id} className="rounded-lg border border-border px-3 py-2">
                    <p className="font-medium text-foreground">{item.description || item.code || "Diagnosis"}</p>
                    <p className="text-xs text-muted-foreground">{[item.code, formatDateTime(item.createdAt)].filter(Boolean).join(" · ")}</p>
                  </div>
                ))}
              </div>
            </SectionCard>

            <SectionCard
              title="Recorded Vitals"
              description="Bedside observations captured across the current record."
              actions={<StatusPill tone="neutral">{vitals.length} entry(s)</StatusPill>}
            >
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
                    ) : vitals.map((item: any) => (
                      <tr key={item.id} className="border-t border-border">
                        <td className="px-3 py-2 text-foreground">{item.bloodPressure || "-"}</td>
                        <td className="px-3 py-2 text-muted-foreground">{item.heartRate || "-"}</td>
                        <td className="px-3 py-2 text-muted-foreground">{item.temperature || "-"}</td>
                        <td className="px-3 py-2 text-muted-foreground">{formatDateTime(item.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>

            <SectionCard title="Clinical Summary" leadIcon={<ShieldAlert className="h-4 w-4 text-muted-foreground" />}>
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
