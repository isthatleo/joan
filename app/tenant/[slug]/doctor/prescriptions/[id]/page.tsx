"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AlertTriangle, ArrowLeft, CheckCircle2, Clock3, FileText, Pill, Printer, RefreshCw, UserRound } from "lucide-react";
import { toast } from "sonner";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";
import { DashboardDefinitionList } from "@/components/zyraos-dashboard";
import { useTenantPath } from "@/hooks/useTenantPath";

function formatDate(value?: string | Date | null) {
  if (!value) return "-";
  return new Date(value).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusTone(status?: string | null): "neutral" | "success" | "warning" | "info" | "destructive" {
  const normalized = String(status || "active").toLowerCase();
  if (normalized === "completed") return "success";
  if (normalized === "discontinued") return "destructive";
  if (normalized === "pending") return "warning";
  if (normalized === "active") return "info";
  return "neutral";
}

function stockTone(status?: string | null): "success" | "warning" | "destructive" {
  if (status === "out_of_stock") return "destructive";
  if (status === "low_stock") return "warning";
  return "success";
}

export default function PrescriptionDetailsPage() {
  const params = useParams();
  const tenantPath = useTenantPath();
  const id = String(params?.id || "");
  const queryClient = useQueryClient();
  const [activeAction, setActiveAction] = useState<"complete" | "discontinue" | "refill" | null>(null);
  const [changeForm, setChangeForm] = useState({
    drugName: "",
    dosage: "",
    frequency: "",
    duration: "",
    quantity: 1,
    route: "oral",
    instructions: "",
    notes: "",
  });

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
      setActiveAction(action);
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
      setActiveAction(null);
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Failed to update prescription");
      setActiveAction(null);
    },
  });

  const changeMutation = useMutation({
    mutationFn: async () => {
      const firstItem = data?.items?.[0];
      const response = await fetch(`/api/doctor/prescriptions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change-medication",
          notes: changeForm.notes,
          item: {
            id: firstItem?.id,
            drugName: changeForm.drugName,
            dosage: changeForm.dosage,
            frequency: changeForm.frequency,
            duration: changeForm.duration,
            quantity: changeForm.quantity,
            route: changeForm.route,
            instructions: changeForm.instructions,
          },
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Failed to change prescription");
      return payload;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["doctor-prescription", id] });
      queryClient.invalidateQueries({ queryKey: ["doctor-prescriptions"] });
      toast.success("Prescription changed");
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Failed to change prescription");
    },
  });

  useEffect(() => {
    const firstItem = data?.items?.[0];
    if (!firstItem) return;
    setChangeForm({
      drugName: firstItem.drugName || data.medication || "",
      dosage: firstItem.dosage || "",
      frequency: firstItem.frequency || "",
      duration: firstItem.duration || "",
      quantity: Number(firstItem.quantity || 1),
      route: firstItem.route || "oral",
      instructions: firstItem.instructions || "",
      notes: data.notes || "",
    });
  }, [data]);

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="CLINICAL / MEDICATION ORDERS"
          title="Prescription Details"
          subtitle="Loading the medication order..."
          className="mb-0"
        />
        <SectionCard>Loading prescription details...</SectionCard>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          eyebrow="CLINICAL / MEDICATION ORDERS"
          title="Prescription Details"
          subtitle="The order could not be displayed."
          className="mb-0"
        />
        <SectionCard className="border-destructive/20 bg-destructive/5 text-sm text-destructive">
          Failed to load this prescription.
        </SectionCard>
      </div>
    );
  }

  const patientDetailPath = tenantPath(`/doctor/patients/${data.patientId}`);
  const patientHistoryPath = tenantPath(`/doctor/analytics/my-patients/${data.patientId}`);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="CLINICAL / MEDICATION ORDERS"
        title="Prescription Details"
        subtitle="Review medication lines, administration progress, and follow-up actions for this order."
        className="mb-0"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={statusTone(data.status)} withDot className="capitalize">{data.status || "active"}</StatusPill>
            <Link
              href={tenantPath("/doctor/prescriptions")}
              className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/40"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Prescriptions
            </Link>
          <Link
            href={patientDetailPath}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted/40"
          >
            <UserRound className="h-4 w-4" />
            Patient
          </Link>
          <Link
            href={patientHistoryPath}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted/40"
          >
            <FileText className="h-4 w-4" />
            History
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted/40"
          >
            <Printer className="h-4 w-4" />
            Print
          </button>
          <button
            type="button"
            onClick={() => actionMutation.mutate({ action: "refill" })}
            disabled={actionMutation.isPending}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted/40 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${actionMutation.isPending && activeAction === "refill" ? "animate-spin" : ""}`} />
            {actionMutation.isPending && activeAction === "refill" ? "Renewing..." : "Renew"}
          </button>
          {data.status !== "completed" && (
            <button
              type="button"
              onClick={() => actionMutation.mutate({ action: "complete" })}
              disabled={actionMutation.isPending}
              className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted/40 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              {actionMutation.isPending && activeAction === "complete" ? "Saving..." : "Complete"}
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
              disabled={actionMutation.isPending}
              className="inline-flex items-center gap-2 rounded-lg border border-destructive/30 px-3 py-2 text-sm font-medium text-destructive hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <AlertTriangle className="h-4 w-4" />
              {actionMutation.isPending && activeAction === "discontinue" ? "Saving..." : "Discontinue"}
            </button>
          )}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Medication Count" value={data.items?.length ?? 0} subtitle="Line items" icon={Pill} tone="info" />
        <StatCard title="Admin Doses" value={data.administrationStats?.administered ?? 0} subtitle={`${data.administrationStats?.pending ?? 0} pending of ${data.administrationStats?.total ?? 0}`} icon={CheckCircle2} tone="success" />
        <StatCard title="Refills Remaining" value={data.refillsRemaining ?? 0} subtitle="Primary order tracking" icon={RefreshCw} tone="warning" />
        <StatCard title="Prescribed" value={formatDate(data.prescribedAt)} subtitle={data.prescribedBy || "Doctor"} icon={Clock3} tone="primary" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.3fr_0.7fr]">
        <SectionCard title="Medication Items" description="Line-level order detail and live stock position.">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40">
                <tr>
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Drug</th>
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Regimen</th>
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Administration</th>
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Refills</th>
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Stock</th>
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
                      <p className="text-xs text-muted-foreground">
                        Qty {item.quantity || 0} {item.route ? `· ${item.route}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-4">
                      {item.administrationProgress?.total ? (
                        <div className="space-y-1 text-xs text-muted-foreground">
                          <p className="font-medium text-foreground">
                            {item.administrationProgress.administered} administered / {item.administrationProgress.total} scheduled
                          </p>
                          <p>{item.administrationProgress.pending} pending</p>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">Pharmacy pickup / take-home</span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-foreground">{item.refills ?? 0}</td>
                    <td className="px-4 py-4">
                      <StatusPill tone={stockTone(item.stockInfo?.status)} withDot className="capitalize">
                        {item.stockInfo?.status?.replaceAll("_", " ") || "not tracked"}
                      </StatusPill>
                      <p className="mt-2 text-xs text-muted-foreground">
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
          <SectionCard title="Patient Context" description="Linked clinical context for this medication order.">
            <DashboardDefinitionList
              items={[
                { label: "Patient", value: data.patientName },
                { label: "Contact", value: data.patientEmail || data.patientPhone || "No contact details" },
                { label: "Diagnosis", value: data.diagnosis || data.indications || "Not specified" },
                { label: "Preferred pharmacy", value: data.pharmacy || "Not specified" },
                { label: "Visit reason", value: data.visitReason || "Prescription review" },
                {
                  label: "History exports",
                  value: (
                    <div className="flex flex-wrap justify-end gap-2">
                      <Link href={patientHistoryPath} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/40">
                        Open history
                      </Link>
                      <Link href={`${patientHistoryPath}?action=pdf`} className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/40">
                        History PDF
                      </Link>
                    </div>
                  ),
                },
              ]}
            />
          </SectionCard>

          <SectionCard title="Clinical Notes" description="Prescribing context and safety review recorded with this order.">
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

          <SectionCard
            title="Change Medication Order"
            description="Use this when the route or dose must change. Pending nurse administrations are cancelled and rebuilt if needed."
          >
            <div className="space-y-3">
              <input
                value={changeForm.drugName}
                onChange={(event) => setChangeForm((current) => ({ ...current, drugName: event.target.value }))}
                placeholder="Medication"
                className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  value={changeForm.dosage}
                  onChange={(event) => setChangeForm((current) => ({ ...current, dosage: event.target.value }))}
                  placeholder="Dosage"
                  className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                />
                <input
                  value={changeForm.frequency}
                  onChange={(event) => setChangeForm((current) => ({ ...current, frequency: event.target.value }))}
                  placeholder="Frequency"
                  className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                />
                <input
                  value={changeForm.duration}
                  onChange={(event) => setChangeForm((current) => ({ ...current, duration: event.target.value }))}
                  placeholder="Duration"
                  className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                />
                <input
                  type="number"
                  min={1}
                  value={changeForm.quantity}
                  onChange={(event) => setChangeForm((current) => ({ ...current, quantity: Number(event.target.value || 1) }))}
                  className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                />
              </div>
              <select
                value={changeForm.route}
                onChange={(event) => setChangeForm((current) => ({ ...current, route: event.target.value }))}
                className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground"
              >
                <option value="oral">Oral</option>
                <option value="iv">IV</option>
                <option value="injection">Injection</option>
                <option value="im">IM</option>
                <option value="subcutaneous">Subcutaneous</option>
                <option value="topical">Topical</option>
                <option value="inhaled">Inhaled</option>
              </select>
              <textarea
                value={changeForm.instructions}
                onChange={(event) => setChangeForm((current) => ({ ...current, instructions: event.target.value }))}
                placeholder="Updated instructions"
                className="min-h-20 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
              <textarea
                value={changeForm.notes}
                onChange={(event) => setChangeForm((current) => ({ ...current, notes: event.target.value }))}
                placeholder="Reason for change, reaction notes, or follow-up plan"
                className="min-h-20 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
              />
              <button
                type="button"
                onClick={() => changeMutation.mutate()}
                disabled={changeMutation.isPending || data.status === "completed" || data.status === "discontinued"}
                className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
              >
                {changeMutation.isPending ? "Saving change..." : "Save Medication Change"}
              </button>
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
