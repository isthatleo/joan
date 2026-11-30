"use client";

import { Card, PageHeader, SectionCard } from "@/components/ui";
import { DashboardStatusBadge } from "@/components/zyraos-dashboard";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { useTenantPath } from "@/hooks/useTenantPath";

export default function EditPaymentPage() {
  const params = useParams();
  const router = useRouter();
  const tenantPath = useTenantPath();
  const slug = params?.slug as string;
  const id = params?.id as string;
  const [form, setForm] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      const res = await fetch(`/api/tenant/${slug}/accountant/payments/${id}`);
      if (res.ok) setForm(await res.json());
    };
    void load();
  }, [slug, id]);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch(`/api/tenant/${slug}/accountant/payments/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(form.amount || 0),
          method: form.method,
          status: form.status,
          transactionId: form.transactionId,
          notes: form.notes,
          fee: Number(form.fee || 0),
        }),
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.error || "Failed to update payment");
      }

      toast.success("Payment updated");
      router.push(tenantPath(`/accountant/payments/${id}`));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update payment");
    } finally {
      setSaving(false);
    }
  };

  if (!form) return <div className="flex h-full items-center justify-center"><Loader2 className="size-5 animate-spin" /></div>;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Edit Payment"
        title="Update payment"
        actions={
          <Link href={tenantPath(`/accountant/payments/${id}`)} className="rounded-lg border border-border p-2 hover:bg-muted" aria-label="Back to payment">
            <ArrowLeft className="size-4" />
          </Link>
        }
      />

      <SectionCard
        title="Payment details"
        description="Adjust the settlement fields that are safe to edit after capture."
        actions={<DashboardStatusBadge status={String(form.status || "pending")} />}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="min-w-0 space-y-2 text-sm"><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Patient</span><input value={form.patientName || ""} readOnly className="h-10 w-full rounded-lg border border-border bg-muted px-3 font-mono text-xs" /></label>
          <label className="min-w-0 space-y-2 text-sm"><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Invoice</span><input value={form.invoiceNumber || form.invoiceId || ""} readOnly className="h-10 w-full rounded-lg border border-border bg-muted px-3 font-mono text-xs" /></label>
          <label className="min-w-0 space-y-2 text-sm"><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Amount</span><input type="number" step="0.01" value={form.amount || 0} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="h-10 w-full rounded-lg border border-border bg-background px-3" /></label>
          <label className="min-w-0 space-y-2 text-sm"><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Fee</span><input type="number" step="0.01" value={form.fee || 0} onChange={(e) => setForm({ ...form, fee: e.target.value })} className="h-10 w-full rounded-lg border border-border bg-background px-3" /></label>
          <label className="min-w-0 space-y-2 text-sm"><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Method</span><select value={form.method || "credit_card"} onChange={(e) => setForm({ ...form, method: e.target.value })} className="h-10 w-full rounded-lg border border-border bg-background px-3"><option value="credit_card">Credit Card</option><option value="bank_transfer">Bank Transfer</option><option value="cash">Cash</option><option value="insurance">Insurance</option><option value="check">Check</option><option value="mobile_money">Mobile Money</option><option value="other">Other</option></select></label>
          <label className="min-w-0 space-y-2 text-sm"><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Status</span><select value={form.status || "pending"} onChange={(e) => setForm({ ...form, status: e.target.value })} className="h-10 w-full rounded-lg border border-border bg-background px-3"><option value="pending">Pending</option><option value="completed">Completed</option><option value="failed">Failed</option><option value="refunded">Refunded</option></select></label>
          <label className="min-w-0 space-y-2 text-sm sm:col-span-2"><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Transaction ID</span><input value={form.transactionId || ""} onChange={(e) => setForm({ ...form, transactionId: e.target.value })} className="h-10 w-full rounded-lg border border-border bg-background px-3" /></label>
          <label className="min-w-0 space-y-2 text-sm sm:col-span-2"><span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Notes</span><textarea value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="min-h-24 w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
        </div>
      </SectionCard>
      <Card className="flex justify-end p-3">
        <button onClick={save} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Save Changes
        </button>
      </Card>
    </div>
  );
}
