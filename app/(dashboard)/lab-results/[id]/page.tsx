"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ArrowLeft, CheckCircle2, Download, FlaskConical, Loader2, Repeat2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, SectionCard, StatusPill } from "@/components/ui";

type ResultDetail = {
  id: string;
  orderId: string;
  patientId: string;
  patientName: string;
  patientEmail: string | null;
  patientPhone: string | null;
  globalPatientId: string | null;
  testName: string | null;
  testCode: string | null;
  category: string | null;
  priority: string | null;
  status: string;
  flag: string;
  summary: string;
  values: Array<{ name: string; value: string; unit?: string; referenceRange?: string; flag: string; interpretation?: string }>;
  notes: string | null;
  attachments: string[];
  fileUrl: string | null;
  performedAt: string | null;
  orderedAt: string | null;
  dueDate: string | null;
  acceptedAt: string | null;
  acceptedByDoctorName: string | null;
  requestedRepeatAt: string | null;
  followUpOrderId: string | null;
  patientPortalEligible: boolean;
};

const categories = ["General", "Hematology", "Chemistry", "Microbiology", "Imaging"];
const priorities = ["routine", "urgent", "critical"];

function flagTone(flag: string): "destructive" | "warning" | "info" | "neutral" | "success" {
  switch (flag) {
    case "critical":
      return "destructive";
    case "high":
      return "warning";
    case "low":
      return "info";
    case "abnormal":
      return "neutral";
    default:
      return "success";
  }
}

function resultStatusTone(status: string): "success" | "neutral" {
  return status === "accepted" ? "success" : "neutral";
}

export default function LabResultDetailPage() {
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const id = params?.id as string;
  const [repeatForm, setRepeatForm] = useState({
    testName: "",
    testCode: "",
    category: "General",
    priority: "routine",
    labLocation: "Main Lab",
    dueDate: "",
    notes: "",
  });

  const resultQuery = useQuery<ResultDetail>({
    queryKey: ["doctor-lab-result", id],
    queryFn: async () => {
      const response = await fetch(`/api/doctor/lab-results/${id}`);
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || "Failed to load lab result");
      }
      return response.json();
    },
  });

  const acceptResult = useMutation({
    mutationFn: async () => {
      const response = await fetch(`/api/doctor/lab-results/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "accept" }),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || "Failed to accept result");
      }
      return response.json();
    },
    onSuccess: async () => {
      toast.success("Lab result accepted.");
      await queryClient.invalidateQueries({ queryKey: ["doctor-lab-result", id] });
      await queryClient.invalidateQueries({ queryKey: ["doctor-lab-results"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const requestRepeat = useMutation({
    mutationFn: async () => {
      const response = await fetch(`/api/doctor/lab-results/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request-repeat", ...repeatForm }),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => ({}));
        throw new Error(error.error || "Failed to request follow-up order");
      }
      return response.json();
    },
    onSuccess: async (data) => {
      toast.success("Follow-up lab order created.");
      if (data.followUpOrder?.id) {
        router.push("/lab-orders");
      }
      await queryClient.invalidateQueries({ queryKey: ["doctor-lab-result", id] });
      await queryClient.invalidateQueries({ queryKey: ["doctor-lab-orders"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const result = resultQuery.data;

  useEffect(() => {
    if (!result) return;
    setRepeatForm((current) => ({
      ...current,
      testName: result.testName || current.testName || "",
      testCode: result.testCode || current.testCode || "",
      category: result.category || current.category || "General",
      priority: result.priority || current.priority || "routine",
    }));
  }, [result]);

  const onRepeatSubmit = async (event: FormEvent) => {
    event.preventDefault();
    await requestRepeat.mutateAsync();
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="CLINICAL / LABORATORY"
        title="Lab Result Details"
        subtitle="Review the result, accept it, or request a follow-up test."
        className="mb-0"
        actions={
          <button
            onClick={() => router.push("/lab-results")}
            className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/40"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>
        }
      />

      {resultQuery.isLoading ? (
        <div className="rounded-2xl border border-border bg-card px-6 py-16 text-center text-muted-foreground shadow-sm">
          <Loader2 className="mx-auto h-6 w-6 animate-spin" />
        </div>
      ) : resultQuery.isError ? (
        <div className="rounded-lg border border-destructive/20 bg-destructive-soft px-4 py-3 text-sm text-destructive-soft-foreground">
          {(resultQuery.error as Error).message}
        </div>
      ) : result ? (
        <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <SectionCard
            title={result.testName || "Result Review"}
            description={`${result.testCode || "No code"} · ${result.category || "General"}`}
            actions={
              <div className="flex flex-wrap gap-2">
                <StatusPill tone={flagTone(result.flag)} className="capitalize">
                  {result.flag}
                </StatusPill>
                <StatusPill tone={resultStatusTone(result.status)} className="capitalize">
                  {result.status.replace("_", " ")}
                </StatusPill>
              </div>
            }
          >
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Patient</p>
                  <p className="mt-1 font-medium text-foreground">{result.patientName}</p>
                  <p className="text-sm text-muted-foreground">{result.globalPatientId || "No patient number"}</p>
                  <p className="text-sm text-muted-foreground">{result.patientPhone || result.patientEmail || "No contact on file"}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Timeline</p>
                  <div className="mt-1 space-y-1 text-foreground tabular-nums">
                    <p>Ordered: {result.orderedAt ? format(new Date(result.orderedAt), "MMM dd, yyyy h:mm a") : "-"}</p>
                    <p className="text-sm text-muted-foreground">Published: {result.performedAt ? format(new Date(result.performedAt), "MMM dd, yyyy h:mm a") : "-"}</p>
                    <p className="text-sm text-muted-foreground">Accepted: {result.acceptedAt ? format(new Date(result.acceptedAt), "MMM dd, yyyy h:mm a") : "Not yet accepted"}</p>
                  </div>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-border">
                <table className="min-w-full divide-y divide-border text-sm">
                  <thead className="bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Parameter</th>
                      <th className="px-4 py-3 font-medium">Value</th>
                      <th className="px-4 py-3 font-medium">Range</th>
                      <th className="px-4 py-3 font-medium">Flag</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-card">
                    {result.values.map((value, index) => (
                      <tr key={`${value.name}-${index}`}>
                        <td className="px-4 py-3 font-medium text-foreground">{value.name}</td>
                        <td className="px-4 py-3 text-foreground tabular-nums">{value.value} {value.unit || ""}</td>
                        <td className="px-4 py-3 text-muted-foreground">{value.referenceRange || "-"}</td>
                        <td className="px-4 py-3">
                          <StatusPill tone={flagTone(value.flag)} className="capitalize">
                            {value.flag}
                          </StatusPill>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {result.notes && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Clinical Notes</p>
                  <div className="mt-2 rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground">
                    {result.notes}
                  </div>
                </div>
              )}
            </div>
          </SectionCard>

          <SectionCard title="Actions" description="Close this review loop or request further work.">
            <div className="space-y-4">
              <div className="space-y-3 rounded-xl border border-border bg-background/70 p-4">
                <p className="text-sm font-medium text-foreground">Doctor review status</p>
                <p className="text-sm text-muted-foreground">
                  {result.acceptedAt
                    ? `Accepted by ${result.acceptedByDoctorName || "doctor"} on ${format(new Date(result.acceptedAt), "MMM dd, yyyy h:mm a")}.`
                    : "This result is still pending doctor acceptance."}
                </p>
                {!result.acceptedAt && (
                  <button
                    onClick={() => acceptResult.mutate()}
                    disabled={acceptResult.isPending}
                    className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
                  >
                    {acceptResult.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                    Accept Result
                  </button>
                )}
              </div>

              {result.fileUrl && (
                <a
                  href={result.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/40"
                >
                  <Download className="h-4 w-4" />
                  Open PDF / Attachment
                </a>
              )}

              <div className="rounded-xl border border-border bg-background/70 p-4">
                <p className="text-sm font-medium text-foreground">Patient portal release</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  {result.patientPortalEligible
                    ? "This patient has a billing record or payment trail that can support later portal release logic."
                    : "No billing/payment trail detected yet for patient-facing result release."}
                </p>
              </div>

              <form onSubmit={onRepeatSubmit} className="space-y-3 rounded-xl border border-border bg-background/70 p-4">
                <div>
                  <p className="text-sm font-medium text-foreground">Request Another Test</p>
                  <p className="text-sm text-muted-foreground">Send a follow-up or repeat order back to the lab.</p>
                </div>
                <input
                  required
                  value={repeatForm.testName || result.testName || ""}
                  onChange={(event) => setRepeatForm((current) => ({ ...current, testName: event.target.value }))}
                  placeholder="Test name"
                  className="h-10 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground outline-none"
                />
                <div className="grid gap-3 md:grid-cols-2">
                  <input
                    value={repeatForm.testCode}
                    onChange={(event) => setRepeatForm((current) => ({ ...current, testCode: event.target.value }))}
                    placeholder={result.testCode || "Test code"}
                    className="h-10 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground outline-none"
                  />
                  <select
                    value={repeatForm.category}
                    onChange={(event) => setRepeatForm((current) => ({ ...current, category: event.target.value }))}
                    className="h-10 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground outline-none"
                  >
                    {categories.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  <select
                    value={repeatForm.priority}
                    onChange={(event) => setRepeatForm((current) => ({ ...current, priority: event.target.value }))}
                    className="h-10 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground outline-none"
                  >
                    {priorities.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                  <input
                    value={repeatForm.labLocation}
                    onChange={(event) => setRepeatForm((current) => ({ ...current, labLocation: event.target.value }))}
                    placeholder="Lab location"
                    className="h-10 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground outline-none"
                  />
                  <input
                    type="datetime-local"
                    value={repeatForm.dueDate}
                    onChange={(event) => setRepeatForm((current) => ({ ...current, dueDate: event.target.value }))}
                    className="h-10 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground outline-none md:col-span-2"
                  />
                </div>
                <textarea
                  value={repeatForm.notes}
                  onChange={(event) => setRepeatForm((current) => ({ ...current, notes: event.target.value }))}
                  rows={4}
                  placeholder="Why is another test required?"
                  className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground outline-none"
                />
                <button
                  type="submit"
                  disabled={requestRepeat.isPending}
                  className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground disabled:opacity-50"
                >
                  {requestRepeat.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Repeat2 className="h-4 w-4" />}
                  Request Another Test
                </button>
                {result.followUpOrderId && (
                  <p className="text-xs text-muted-foreground">
                    Existing follow-up order: {result.followUpOrderId}
                  </p>
                )}
              </form>
            </div>
          </SectionCard>
        </div>
      ) : null}
    </div>
  );
}
