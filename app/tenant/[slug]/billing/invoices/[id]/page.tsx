"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Download, Loader2, RefreshCw } from "lucide-react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  PageHeader,
  SectionCard,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { DashboardDefinitionList, DashboardStatusBadge } from "@/components/zyraos-dashboard";

function money(value: number) {
  return `$${Number(value || 0).toFixed(2)}`;
}

function formatDate(value?: string) {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not set" : date.toLocaleString();
}

export default function InvoiceDetailPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const id = params?.id as string;
  const [invoice, setInvoice] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const res = await fetch(`/api/tenant/${slug}/billing/admin?invoiceId=${encodeURIComponent(id)}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to load invoice");
      setInvoice(data.invoice);
    } catch (loadError: any) {
      setError(loadError?.message || "Failed to load invoice");
      setInvoice(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (slug && id) load();
  }, [slug, id]);

  const controlClass = "inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted disabled:opacity-60";
  const backLink = (
    <Link href={`/tenant/${slug}/billing`} className={controlClass}>
      <ArrowLeft className="size-4" />Back to billing
    </Link>
  );

  if (loading) return <SectionCard className="flex min-h-[50vh] items-center justify-center"><Loader2 className="size-8 animate-spin text-primary" /></SectionCard>;

  if (!invoice) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <PageHeader
          eyebrow="Billing"
          title="Invoice detail"
          subtitle="Review the invoice record for this tenant."
          className="mb-0"
          actions={backLink}
        />
        {error && <SectionCard className="border-destructive/30 bg-destructive/10 text-sm text-destructive">{error}</SectionCard>}
        <SectionCard className="text-sm text-muted-foreground">Invoice not found.</SectionCard>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        eyebrow="Billing"
        title="Invoice detail"
        subtitle="Review invoice totals, status, and payment history for this tenant billing record."
        className="mb-0"
        actions={
          <>
            {backLink}
            <button onClick={() => load(true)} disabled={refreshing} className={controlClass}><RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />Refresh</button>
            <a href={`/api/tenant/${slug}/billing/invoices/${id}/download`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90">
              <Download className="size-4" />
              Download Invoice
            </a>
          </>
        }
      />

      {error && <SectionCard className="border-destructive/30 bg-destructive/10 text-sm text-destructive">{error}</SectionCard>}

      <SectionCard title="Invoice summary" description="Amounts and current collection status.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard title="Total" value={money(invoice.totalAmount)} tone="primary" />
          <StatCard title="Paid" value={money(invoice.paidAmount)} tone="success" />
          <StatCard title="Due" value={money(invoice.amountDue)} tone="warning" />
          <Card className="min-w-0 p-4">
            <CardHeader className="pb-2"><CardTitle className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Status</CardTitle></CardHeader>
            <CardContent><DashboardStatusBadge status={invoice.status} /></CardContent>
          </Card>
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard title="Invoice metadata" description="Identifiers and billing timeline for this record.">
          <DashboardDefinitionList
            items={[
              { label: "Invoice number", value: `#${invoice.invoiceNumber || ""}`, mono: true },
              { label: "Patient", value: invoice.patientName || "Not set" },
              { label: "Email", value: invoice.patientEmail || "No email" },
              { label: "Created", value: formatDate(invoice.createdAt) },
              { label: "Updated", value: formatDate(invoice.updatedAt) },
              { label: "Due date", value: formatDate(invoice.dueDate) },
              { label: "Terms", value: invoice.paymentTerms || "Not set" },
            ]}
          />
        </SectionCard>

        <SectionCard title="Description and notes" description="Free-text billing context recorded with the invoice.">
          <div className="space-y-3 text-sm text-muted-foreground">
            <p className="whitespace-pre-wrap">{invoice.description || "No description."}</p>
            {invoice.notes && <p className="whitespace-pre-wrap">{invoice.notes}</p>}
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Payment history" description="Payments recorded against this invoice." flush>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="px-5 py-3">Method</TableHead>
              <TableHead className="px-5 py-3">Processed</TableHead>
              <TableHead className="px-5 py-3">Status</TableHead>
              <TableHead className="px-5 py-3 text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invoice.payments?.length ? invoice.payments.map((payment: any) => (
              <TableRow key={payment.id}>
                <TableCell className="px-5 py-3"><p className="font-medium">{payment.method}</p><p className="text-xs text-muted-foreground">{payment.status}</p></TableCell>
                <TableCell className="px-5 py-3">{formatDate(payment.processedAt)}</TableCell>
                <TableCell className="px-5 py-3">{payment.status}</TableCell>
                <TableCell className="px-5 py-3 text-right font-semibold tabular-nums">{money(payment.amount)}</TableCell>
              </TableRow>
            )) : <TableRow><TableCell colSpan={4} className="py-10 text-center text-muted-foreground">No payments recorded.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </SectionCard>
    </div>
  );
}
