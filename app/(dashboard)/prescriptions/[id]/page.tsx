"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, AlertTriangle, ArrowLeft, CheckCircle2, Clock3, Pill, Printer, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { KPICard } from "@/components/KPICard";
import { PageHeader, SectionCard, StatusPill } from "@/components/ui";

function formatDate(value?: string | Date | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusTone(status?: string | null): "success" | "destructive" | "warning" | "info" {
  const normalized = String(status || "active").toLowerCase();
  if (normalized === "completed") return "success";
  if (normalized === "discontinued") return "destructive";
  if (normalized === "pending") return "warning";
  return "info";
}

function stockTone(status?: string | null): "destructive" | "warning" | "success" {
  if (status === "out_of_stock") return "destructive";
  if (status === "low_stock") return "warning";
  return "success";
}

export default function PrescriptionDetailsPage() {
  const params = useParams();
  const id = String(params?.id || "");
  const queryClient = useQueryClient();

  const { data, isLoading, isError } = useQuery({
    queryKey: ["doctor-prescription", id],
    queryFn: async () => {
      const response = await fetch(`/api/doctor/prescriptions/${id}`);
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Failed to load prescription");
      return payload;
    },
    enabled: Boolean(id),
  });

  const actionMutation = useMutation({
    mutationFn: async ({ action }: { action: "complete" | "discontinue" | "refill" }) => {
      const response = await fetch(`/api/doctor/prescriptions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, refillAmount: action === "refill" ? 1 : undefined }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Failed to update prescription");
      return payload;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["doctor-prescription", id] });
      queryClient.invalidateQueries({ queryKey: ["doctor-prescriptions"] });
      toast.success(
        variables.action === "refill"
          ? "Prescription renewed"
          : variables.action === "complete"
            ? "Prescription marked complete"
            : "Prescription discontinued"
      );
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Failed to update prescription");
    },
  });

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="PHARMACY / MEDICATION ORDERS"
          title="Prescription"
          subtitle="Medication order details"
          className="mb-0"
        />
        <div className="rounded-xl border border-border bg-card px-5 py-8 text-sm text-muted-foreground shadow-sm">
          Loading prescription details...
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="PHARMACY / MEDICATION ORDERS"
          title="Prescription"
          subtitle="Medication order details"
          className="mb-0"
        />
        <div className="rounded-xl border border-destructive/20 bg-destructive-soft px-5 py-8 text-sm text-destructive-soft-foreground shadow-sm">
          Failed to load this prescription.
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="PHARMACY / MEDICATION ORDERS"
        title={data.medication || "Prescription"}
        subtitle="Review medication order details, inventory status, and prescription actions."
        className="mb-0"
        actions={
          <>
            <StatusPill tone={statusTone(data.status)} className="capitalize">
              {data.status || "active"}
            </StatusPill>
            <Link
              href="/prescriptions"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted/40"
              aria-label="Back to prescriptions"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground hover:bg-muted/40"
            >
              <Printer className="h-4 w-4" />
              Print
            </button>
            <button
              type="button"
              onClick={() => actionMutation.mutate({ action: "refill" })}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground hover:bg-muted/40"
            >
              <RefreshCw className="h-4 w-4" />
              Renew
            </button>
            {data.status !== "completed" && (
              <button
                type="button"
                onClick={() => actionMutation.mutate({ action: "complete" })}
                className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground hover:bg-muted/40"
              >
                <CheckCircle2 className="h-4 w-4" />
                Complete
              </button>
            )}
            {data.status !== "discontinued" && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Discontinue this prescription?")) {
                    actionMutation.mutate({ action: "discontinue" });
                  }
                }}
                className="inline-flex items-center gap-2 rounded-lg border border-destructive/30 bg-card px-3 py-2 text-sm font-medium text-destructive hover:bg-destructive-soft"
              >
                <AlertTriangle className="h-4 w-4" />
                Discontinue
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <KPICard title="Medication Count" value={data.items?.length ?? 0} subtitle="Line items" icon={Pill} tone="info" />
        <KPICard title="Refills Remaining" value={data.refillsRemaining ?? 0} subtitle="Primary order tracking" icon={RefreshCw} tone="warning" />
        <KPICard title="Prescribed" value={formatDate(data.prescribedAt)} subtitle={data.prescribedBy || "Doctor"} icon={Clock3} tone="primary" />
        <KPICard title="Order Status" value={String(data.status || "active").replace("_", " ")} subtitle="Prescription lifecycle" icon={Activity} tone={statusTone(data.status)} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_0.7fr]">
        <SectionCard title="Medication items">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Drug</th>
                  <th className="px-4 py-3 font-medium">Regimen</th>
                  <th className="px-4 py-3 font-medium">Refills</th>
                  <th className="px-4 py-3 font-medium">Stock</th>
                </tr>
              </thead>
              <tbody>
                {(data.items ?? []).map((item: any) => (
                  <tr key={item.id} className="border-t border-border align-top">
                    <td className="px-4 py-4">
                      <p className="font-medium text-foreground">{item.drugName}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.genericName || "No generic metadata"} {item.strength ? `· ${item.strength}` : ""}
                      </p>
                      {item.instructions && (
                        <p className="mt-2 text-xs text-muted-foreground">{item.instructions}</p>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <p className="text-foreground">{item.dosage || "-"}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.frequency || "No frequency"} · {item.duration || "No duration"}
                      </p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        Qty {item.quantity || 0} {item.route ? `· ${item.route}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-4 text-foreground tabular-nums">{item.refills ?? 0}</td>
                    <td className="px-4 py-4">
                      <StatusPill tone={stockTone(item.stockInfo?.status)} className="capitalize">
                        {item.stockInfo?.status?.replaceAll("_", " ") || "not tracked"}
                      </StatusPill>
                      <p className="mt-2 text-xs text-muted-foreground tabular-nums">
                        {item.stockInfo?.totalQuantity ?? 0} units available
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>

        <div className="flex flex-col gap-6">
          <SectionCard title="Patient context">
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-muted-foreground">Patient</dt>
                <dd className="font-medium text-foreground">{data.patientName}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Contact</dt>
                <dd className="text-foreground">{data.patientEmail || data.patientPhone || "No contact details"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Diagnosis</dt>
                <dd className="text-foreground">{data.diagnosis || data.indications || "Not specified"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Preferred pharmacy</dt>
                <dd className="text-foreground">{data.pharmacy || "Not specified"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Visit reason</dt>
                <dd className="text-foreground">{data.visitReason || "Prescription review"}</dd>
              </div>
            </dl>
          </SectionCard>

          <SectionCard title="Clinical notes">
            <div className="space-y-3 text-sm text-foreground">
              <p>{data.notes || "No additional notes recorded."}</p>
              {Array.isArray(data.interactions) && data.interactions.length > 0 && (
                <div>
                  <p className="font-medium text-foreground">Interaction watch-outs</p>
                  <ul className="mt-2 space-y-1 text-muted-foreground">
                    {data.interactions.map((item: string, index: number) => (
                      <li key={index}>- {item}</li>
                    ))}
                  </ul>
                </div>
              )}
              {Array.isArray(data.sideEffects) && data.sideEffects.length > 0 && (
                <div>
                  <p className="font-medium text-foreground">Side effects discussed</p>
                  <ul className="mt-2 space-y-1 text-muted-foreground">
                    {data.sideEffects.map((item: string, index: number) => (
                      <li key={index}>- {item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
