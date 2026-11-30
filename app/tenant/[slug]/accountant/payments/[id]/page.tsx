"use client";

import { PageHeader, SectionCard, StatCard } from "@/components/ui";
import { DashboardDefinitionList, DashboardStatusBadge } from "@/components/zyraos-dashboard";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CreditCard, Loader2, RefreshCcw } from "lucide-react";
import { toast } from "sonner";
import { useTenantPath } from "@/hooks/useTenantPath";

export default function PaymentDetailPage() {
  const params = useParams();
  const tenantPath = useTenantPath();
  const slug = params?.slug as string;
  const id = params?.id as string;
  const [payment, setPayment] = useState<any>(null);
  const [processingRefund, setProcessingRefund] = useState(false);

  const load = async () => {
    const res = await fetch(`/api/tenant/${slug}/accountant/payments/${id}`);
    if (res.ok) setPayment(await res.json());
  };

  useEffect(() => {
    void load();
  }, [slug, id]);

  const refund = async () => {
    const amount = prompt("Enter refund amount", String(payment.amount || 0));
    if (!amount) return;
    setProcessingRefund(true);
    try {
      const res = await fetch(`/api/tenant/${slug}/accountant/payments/${id}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: Number(amount) }),
      });
      if (!res.ok) throw new Error("Failed to refund payment");
      toast.success("Refund processed");
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to refund payment");
    } finally {
      setProcessingRefund(false);
    }
  };

  if (!payment) return <div className="flex h-full items-center justify-center"><Loader2 className="size-5 animate-spin" /></div>;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Payment Detail"
        title={`Payment #${payment.id}`}
        actions={
          <div className="flex gap-2">
            <Link href={tenantPath("/accountant/payments")} className="rounded-lg border border-border p-2 hover:bg-muted" aria-label="Back to payments"><ArrowLeft className="size-4" /></Link>
            <Link href={tenantPath(`/accountant/payments/${id}/edit`)} className="rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-muted">Edit Payment</Link>
            {payment.status === "completed" ? <button onClick={refund} disabled={processingRefund} className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{processingRefund ? <Loader2 className="size-4 animate-spin" /> : <RefreshCcw className="size-4" />}Refund</button> : null}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Amount" value={`$${Number(payment.amount || 0).toFixed(2)}`} subtitle="Captured value" icon={CreditCard} tone="primary" />
        <StatCard title="Fee" value={`$${Number(payment.fee || 0).toFixed(2)}`} subtitle="Processing fee" tone="info" />
        <StatCard title="Refunded" value={`$${Number(payment.refundAmount || 0).toFixed(2)}`} subtitle="Returned to payer" tone="warning" />
        <StatCard title="Net captured" value={`$${Math.max(0, Number(payment.amount || 0) - Number(payment.refundAmount || 0)).toFixed(2)}`} subtitle="After refunds" tone="success" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="grid min-w-0 gap-6 lg:col-span-2">
          <SectionCard title="Payment Summary" description="Transaction metadata and linked records.">
            <DashboardDefinitionList
              items={[
                { label: "Patient", value: payment.patientName || "-" },
                { label: "Patient Email", value: payment.patientEmail || "-", mono: true },
                { label: "Invoice", value: payment.invoiceNumber || payment.invoiceId || "-", mono: true },
                { label: "Method", value: String(payment.method || "").replace(/_/g, " ") },
                { label: "Status", value: <DashboardStatusBadge status={String(payment.status || "pending")} /> },
                { label: "Transaction ID", value: payment.transactionId || "-", mono: true },
                { label: "Created", value: payment.createdAt ? new Date(payment.createdAt).toLocaleString() : "-", mono: true },
                { label: "Processed", value: payment.processedAt ? new Date(payment.processedAt).toLocaleString() : "-", mono: true },
              ]}
              className="md:grid md:grid-cols-2 md:gap-x-8"
            />
          </SectionCard>
          <SectionCard title="Notes" description="Additional context recorded with this payment.">
            <p className="text-sm text-muted-foreground">{payment.notes || "No notes recorded for this payment."}</p>
          </SectionCard>
        </div>

        <SectionCard title="Amounts" description="Settlement breakdown.">
          <DashboardDefinitionList
            items={[
              { label: "Amount", value: `$${Number(payment.amount || 0).toFixed(2)}`, mono: true },
              { label: "Fee", value: `$${Number(payment.fee || 0).toFixed(2)}`, mono: true },
              { label: "Refunded", value: `$${Number(payment.refundAmount || 0).toFixed(2)}`, mono: true },
              { label: "Net Captured", value: `$${Math.max(0, Number(payment.amount || 0) - Number(payment.refundAmount || 0)).toFixed(2)}`, mono: true },
            ]}
          />
        </SectionCard>
      </div>
    </div>
  );
}
