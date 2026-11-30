"use client";

import { Card, PageHeader, SectionCard, StatCard } from "@/components/ui";
import { DashboardDefinitionList, DashboardStatusBadge } from "@/components/zyraos-dashboard";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Download, Eye, Loader2, Mail, Pencil, Receipt, CheckCircle } from "lucide-react";
import { toast } from "sonner";
import { useTenantPath } from "@/hooks/useTenantPath";
import { exportElementAsPdf, exportElementAsPng } from "@/lib/export/page-export";

const orange = "#F97316";

type InvoiceItem = { description: string; quantity?: number; unitPrice?: number; amount?: number; category?: string };
type InvoiceDetail = {
  id: string;
  invoiceNumber?: string;
  patientName: string;
  patientEmail?: string;
  totalAmount: number;
  amountDue: number;
  paidAmount: number;
  status: string;
  dueDate?: string;
  createdAt?: string;
  description?: string;
  notes?: string;
  paymentTerms?: string;
  items?: InvoiceItem[];
};

export default function InvoiceDetailPage() {
  const params = useParams();
  const tenantPath = useTenantPath();
  const slug = params?.slug as string;
  const id = params?.id as string;
  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const exportRef = useRef<HTMLDivElement | null>(null);

  const load = async () => {
    const res = await fetch(`/api/tenant/${slug}/accountant/billing/invoices/${id}`);
    if (res.ok) setInvoice(await res.json());
    setLoading(false);
  };

  useEffect(() => {
    void load();
  }, [slug, id]);

  const sendReminder = async () => {
    const res = await fetch(`/api/tenant/${slug}/accountant/billing/invoices/${id}/reminder`, { method: "POST" });
    if (res.ok) toast.success("Reminder sent");
    else toast.error("Failed to send reminder");
  };

  const markPaid = async () => {
    const res = await fetch(`/api/tenant/${slug}/accountant/billing/invoices/${id}/mark-paid`, { method: "POST" });
    if (res.ok) {
      toast.success("Invoice marked as paid");
      await load();
    } else {
      toast.error("Failed to mark invoice as paid");
    }
  };

  const exportInvoice = async (format: "pdf" | "png") => {
    if (!exportRef.current) return;
    try {
      const filename = `invoice-${invoice?.invoiceNumber || invoice?.id}.${format}`;
      if (format === "pdf") await exportElementAsPdf(exportRef.current, filename);
      else await exportElementAsPng(exportRef.current, filename);
      toast.success(`Invoice exported as ${format.toUpperCase()}`);
    } catch {
      toast.error("Failed to export invoice");
    }
  };

  const items = useMemo(() => {
    if (!invoice) return [] as InvoiceItem[];
    if (invoice.items?.length) return invoice.items;
    return invoice.description ? [{ description: invoice.description, quantity: 1, unitPrice: invoice.totalAmount, amount: invoice.totalAmount, category: "service" }] : [];
  }, [invoice]);

  if (loading) return <div className="flex h-full items-center justify-center"><Loader2 className="size-5 animate-spin" /></div>;
  if (!invoice) return <div className="text-sm text-muted-foreground">Invoice not found.</div>;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Invoice Detail"
        title={`Invoice #${invoice.invoiceNumber || invoice.id}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={tenantPath("/accountant/billing/invoices")} className="rounded-lg border border-border p-2 hover:bg-muted" aria-label="Back to invoices"><ArrowLeft className="size-4" /></Link>
            <button onClick={() => exportInvoice("pdf")} className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-muted"><Download className="size-4" />PDF</button>
            <button onClick={() => exportInvoice("png")} className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-muted"><Eye className="size-4" />PNG</button>
            <button onClick={sendReminder} className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-muted"><Mail className="size-4" />Reminder</button>
            {invoice.status !== "paid" ? <button onClick={markPaid} className="inline-flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white"><CheckCircle className="size-4" />Mark Paid</button> : null}
            <Link href={tenantPath(`/accountant/billing/invoices/${id}/edit`)} className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-semibold hover:bg-muted"><Pencil className="size-4" />Edit</Link>
          </div>
        }
      />

      <div ref={exportRef} className="flex flex-col gap-6">
        <SectionCard
          title="Billing Statement"
          description="Invoice metadata and billing period."
          actions={<DashboardStatusBadge status={invoice.status || "pending"} />}
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Hospital Invoice</p>
          <p className="mt-1 text-sm text-muted-foreground">Prepared for {invoice.patientName}</p>
          <DashboardDefinitionList
            className="mt-4 sm:grid sm:grid-cols-2 sm:gap-x-8"
            items={[
              { label: "Invoice No", value: invoice.invoiceNumber || invoice.id, mono: true },
              { label: "Issue Date", value: invoice.createdAt ? new Date(invoice.createdAt).toLocaleDateString() : "-", mono: true },
              { label: "Due Date", value: invoice.dueDate ? new Date(invoice.dueDate).toLocaleDateString() : "-", mono: true },
            ]}
          />
        </SectionCard>

        <div className="grid gap-6 md:grid-cols-2">
          <SectionCard title="Bill To">
            <p className="font-semibold text-foreground">{invoice.patientName}</p>
            <p className="text-sm text-muted-foreground">{invoice.patientEmail || "No email on file"}</p>
          </SectionCard>
          <SectionCard title="Terms">
            <p className="text-sm text-foreground">{invoice.paymentTerms || "Standard hospital billing terms"}</p>
            {invoice.notes ? <p className="mt-3 text-sm text-muted-foreground">{invoice.notes}</p> : null}
          </SectionCard>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <StatCard title="Invoice total" value={`$${invoice.totalAmount.toFixed(2)}`} subtitle="Billed amount" tone="primary" />
          <StatCard title="Paid" value={`$${invoice.paidAmount.toFixed(2)}`} subtitle="Amount received" tone="success" />
          <StatCard title="Amount due" value={`$${invoice.amountDue.toFixed(2)}`} subtitle="Outstanding balance" tone="warning" />
        </div>

        <SectionCard flush title="Line items" description="Services and charges recorded on this invoice.">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-muted/40">
                <tr>
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Description</th>
                  <th className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Category</th>
                  <th className="px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Qty</th>
                  <th className="px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Unit Price</th>
                  <th className="px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Line Total</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => {
                  const qty = Number(item.quantity || 1);
                  const unitPrice = Number(item.unitPrice ?? item.amount ?? 0);
                  const lineTotal = Number(item.amount ?? qty * unitPrice);
                  return (
                    <tr key={`${item.description}-${index}`} className="border-t border-border">
                      <td className="px-4 py-3 font-medium">{item.description}</td>
                      <td className="px-4 py-3 text-muted-foreground capitalize">{item.category || "service"}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{qty}</td>
                      <td className="px-4 py-3 text-right tabular-nums">${unitPrice.toFixed(2)}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">${lineTotal.toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>

        <div className="grid gap-6 md:grid-cols-2">
          <SectionCard title="Payment summary" description="Amounts applied to this statement.">
            <DashboardDefinitionList
              items={[
                { label: "Subtotal", value: `$${invoice.totalAmount.toFixed(2)}`, mono: true },
                { label: "Paid", value: `$${invoice.paidAmount.toFixed(2)}`, mono: true },
                { label: "Outstanding", value: `$${invoice.amountDue.toFixed(2)}`, mono: true },
                {
                  label: "Total Due",
                  value: <span className="font-semibold" style={{ color: orange }}>${invoice.amountDue.toFixed(2)}</span>,
                  mono: true,
                },
              ]}
            />
          </SectionCard>
          <Card className="border-orange-200/70 bg-orange-50/50 p-4 text-sm text-muted-foreground">
            <div className="mb-2 flex items-center gap-2 font-semibold text-foreground"><Receipt className="size-4 text-orange-500" />Hospital Billing Notice</div>
            Please retain this invoice for your records. Prescription, procedure, and service charges shown above are generated from the live billing ledger for this patient account.
          </Card>
        </div>
      </div>
    </div>
  );
}
