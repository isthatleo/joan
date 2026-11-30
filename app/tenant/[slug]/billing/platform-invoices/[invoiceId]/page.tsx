"use client";

import Link from "next/link";
import type { Ref } from "react";
import { useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2, Clock, CreditCard, Download, FileImage, Loader2, MessageSquareWarning, Printer, RefreshCw, ReceiptText, Sparkles } from "lucide-react";
import { toJpeg, toPng } from "html-to-image";
import jsPDF from "jspdf";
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

type Invoice = {
  id: string;
  invoiceNumber: string;
  status: string;
  currency: string;
  subtotal: number;
  tax: number;
  total: number;
  amountPaid: number;
  amountDue: number;
  billingEmail?: string | null;
  billingName?: string | null;
  issuedAt: string;
  dueAt: string;
  paidAt?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  lineItems: Array<{ description: string; quantity: number; unitPrice: number; amount: number }>;
  notes?: string;
  metadata?: Record<string, any>;
  tenant?: { name?: string | null; slug?: string | null; plan?: string | null; contactEmail?: string | null } | null;
  plan?: { name?: string | null; code?: string | null; supportLevel?: string | null } | null;
};

function money(currency: string, value: number) {
  return new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "USD", maximumFractionDigits: 2 }).format(Number(value || 0));
}

function formatDate(value?: string | null) {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not set" : date.toLocaleDateString();
}

export default function HospitalPlatformInvoiceDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const slug = params?.slug as string;
  const invoiceId = params?.invoiceId as string;
  const invoiceRef = useRef<HTMLDivElement>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [disputeMessage, setDisputeMessage] = useState("");
  const [confirmingPayment, setConfirmingPayment] = useState(searchParams?.get("paid") === "pending");

  async function load(silent = false) {
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const res = await fetch(`/api/tenant/${slug}/billing/platform-invoices/${invoiceId}`, { cache: "no-store", credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Failed to load invoice");
      setInvoice(data.invoice);
    } catch (loadError: any) {
      setError(loadError?.message || "Failed to load invoice");
      setInvoice(null);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    if (slug && invoiceId) void load();
  }, [slug, invoiceId]);

  // A "Pay with Pesapal" click redirects the browser away and back with ?paid=pending —
  // the actual status flip happens async via Pesapal's IPN, so poll briefly for it to land.
  useEffect(() => {
    if (!confirmingPayment) return;
    let attempts = 0;
    const interval = setInterval(async () => {
      attempts += 1;
      await load(true);
      if (attempts >= 8) clearInterval(interval);
    }, 3000);
    return () => clearInterval(interval);
  }, [confirmingPayment, slug, invoiceId]);

  useEffect(() => {
    if (confirmingPayment && invoice?.status === "paid") {
      setConfirmingPayment(false);
      setNotice("Payment confirmed — thank you.");
      router.replace(`/tenant/${slug}/billing/platform-invoices/${invoiceId}`);
    }
  }, [confirmingPayment, invoice?.status, slug, invoiceId, router]);

  async function payWithPesapal() {
    setBusy("pay");
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/tenant/${slug}/billing/platform-invoices/${invoiceId}/pay`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Could not start Pesapal checkout");
      window.location.href = data.redirectUrl;
    } catch (payError: any) {
      setError(payError?.message || "Could not start Pesapal checkout");
      setBusy("");
    }
  }

  async function runAction(action: "acknowledge" | "dispute") {
    setBusy(action);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/tenant/${slug}/billing/platform-invoices/${invoiceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(action === "dispute" ? { action, message: disputeMessage } : { action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Invoice action failed");
      setInvoice(data.invoice);
      setNotice(action === "acknowledge" ? "Invoice marked as reviewed." : "Clarification request sent to the super admin team.");
      if (action === "dispute") setDisputeMessage("");
    } catch (actionError: any) {
      setError(actionError?.message || "Invoice action failed");
    } finally {
      setBusy("");
    }
  }

  async function exportImage(type: "png" | "jpg") {
    if (!invoiceRef.current || !invoice) return;
    const dataUrl = type === "png"
      ? await toPng(invoiceRef.current, { pixelRatio: 2, backgroundColor: "#ffffff" })
      : await toJpeg(invoiceRef.current, { quality: 0.95, pixelRatio: 2, backgroundColor: "#ffffff" });
    download(dataUrl, `${invoice.invoiceNumber}.${type}`);
  }

  async function exportPdf() {
    if (!invoiceRef.current || !invoice) return;
    const dataUrl = await toPng(invoiceRef.current, { pixelRatio: 2, backgroundColor: "#ffffff" });
    const pdf = new jsPDF("p", "pt", "a4");
    const width = pdf.internal.pageSize.getWidth();
    const img = new Image();
    img.src = dataUrl;
    await new Promise((resolve) => { img.onload = resolve; });
    const height = (img.height * width) / img.width;
    pdf.addImage(dataUrl, "PNG", 0, 0, width, height);
    pdf.save(`${invoice.invoiceNumber}.pdf`);
  }

  const tenantReview = invoice?.metadata?.tenantReview || {};
  const disputes = Array.isArray(invoice?.metadata?.disputes) ? invoice?.metadata?.disputes : [];

  const controlClass = "inline-flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground transition hover:bg-muted disabled:opacity-60";

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #tenant-platform-invoice-print, #tenant-platform-invoice-print * { visibility: visible !important; }
          #tenant-platform-invoice-print { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; }
        }
      `}</style>

      <PageHeader
        eyebrow="Hospital Invoice"
        title="Platform invoice detail"
        subtitle="View platform subscription, retainer, provisioning, maintenance, and manual invoices issued by super admin."
        className="mb-0 print:hidden"
        actions={
          <>
            <Link href={`/tenant/${slug}/billing`} className={controlClass}>
              <ArrowLeft className="size-4" /> Back to billing
            </Link>
            <button onClick={() => load(true)} disabled={refreshing} className={controlClass}>
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} /> Refresh
            </button>
            <button onClick={() => window.print()} disabled={!invoice} className={controlClass}>
              <Printer className="size-4" /> Print
            </button>
            <button onClick={exportPdf} disabled={!invoice} className={controlClass}>
              <Download className="size-4" /> PDF
            </button>
            <button onClick={() => exportImage("png")} disabled={!invoice} className={controlClass}>
              <FileImage className="size-4" /> PNG
            </button>
            <button onClick={() => exportImage("jpg")} disabled={!invoice} className={controlClass}>
              <FileImage className="size-4" /> JPG
            </button>
          </>
        }
      />

      {(error || notice) && (
        <SectionCard className={`print:hidden ${error ? "border-destructive/30 bg-destructive/10 text-sm text-destructive" : "border-success/30 bg-success/10 text-sm text-success-soft-foreground"}`}>
          {error || notice}
        </SectionCard>
      )}

      {confirmingPayment && (
        <SectionCard className="flex flex-wrap items-center gap-2 border-info/30 bg-info-soft text-sm text-info-soft-foreground print:hidden">
          <Loader2 className="size-4 animate-spin" /> Confirming your Pesapal payment — this can take a few seconds.
        </SectionCard>
      )}

      {loading ? (
        <SectionCard className="flex min-h-[420px] items-center justify-center"><Loader2 className="size-7 animate-spin text-primary" /></SectionCard>
      ) : invoice ? (
        <div className="grid min-w-0 gap-6 xl:grid-cols-[1fr_360px]">
          <div className="flex min-w-0 flex-col gap-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 print:hidden">
              <Card className="min-w-0 p-4">
                <CardHeader className="pb-2"><CardTitle className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Status</CardTitle></CardHeader>
                <CardContent><DashboardStatusBadge status={invoice.status} /></CardContent>
              </Card>
              <StatCard title="Total" value={money(invoice.currency, invoice.total)} icon={ReceiptText} tone="primary" />
              <StatCard title="Amount Due" value={money(invoice.currency, invoice.amountDue)} icon={AlertTriangle} tone="warning" />
              <StatCard title="Due Date" value={formatDate(invoice.dueAt)} icon={Clock} tone="neutral" />
            </div>

            <InvoiceTemplate invoice={invoice} refEl={invoiceRef} />
          </div>

          <aside className="flex min-w-0 flex-col gap-4 print:hidden">
            {invoice.status !== "paid" && invoice.amountDue > 0 && (
              <SectionCard
                title="Pay this invoice"
                description={`Pay ${money(invoice.currency, invoice.amountDue)} securely with Pesapal. You'll be redirected to complete checkout, then brought back here.`}
                className="border-primary/30 bg-primary-soft/30"
                actions={<span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary-foreground"><Sparkles className="size-3" />Recommended</span>}
              >
                <button onClick={payWithPesapal} disabled={busy === "pay"} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60">
                  {busy === "pay" ? <Loader2 className="size-4 animate-spin" /> : <CreditCard className="size-4" />}
                  Pay with Pesapal
                </button>
              </SectionCard>
            )}

            <SectionCard
              title="Admin Actions"
              description="Reviewing or disputing an invoice does not change what's owed — use “Pay with Pesapal” above to settle it."
            >
              <button onClick={() => runAction("acknowledge")} disabled={busy === "acknowledge"} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60">
                {busy === "acknowledge" ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
                Mark reviewed
              </button>
              <Card className="mt-4 min-w-0 p-3 text-sm">
                <p className="font-semibold">Review status</p>
                <p className="mt-1 text-muted-foreground">{tenantReview.acknowledgedAt ? `Reviewed by ${tenantReview.acknowledgedByName || "hospital admin"} on ${formatDate(tenantReview.acknowledgedAt)}` : "Not reviewed yet."}</p>
              </Card>
            </SectionCard>

            <SectionCard
              title="Request Clarification"
              description="Send a dispute or clarification request to the super admin billing team."
            >
              <textarea value={disputeMessage} onChange={(event) => setDisputeMessage(event.target.value)} rows={5} placeholder="Explain what needs clarification..." className="w-full rounded-lg border border-border bg-background p-3 text-sm outline-none focus:border-primary/50" />
              <button onClick={() => runAction("dispute")} disabled={busy === "dispute" || disputeMessage.trim().length < 8} className={controlClass + " mt-3 w-full justify-center"}>
                {busy === "dispute" ? <Loader2 className="size-4 animate-spin" /> : <MessageSquareWarning className="size-4" />}
                Send request
              </button>
            </SectionCard>

            <SectionCard title="Clarification History" description="Requests and responses recorded for this invoice.">
              <div className="space-y-3">
                {disputes.length === 0 ? <p className="text-sm text-muted-foreground">No clarification requests for this invoice.</p> : disputes.map((item: any, index: number) => (
                  <Card key={`${item.id || "dispute"}-${index}`} className="min-w-0 p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">{item.createdByName || "Hospital admin"}</p>
                      <DashboardStatusBadge status={item.status || "open"} />
                    </div>
                    <p className="mt-2 text-muted-foreground">{item.message}</p>
                    <p className="mt-2 text-xs text-muted-foreground">{formatDate(item.createdAt)}</p>
                  </Card>
                ))}
              </div>
            </SectionCard>
          </aside>
        </div>
      ) : (
        <SectionCard className="text-center text-muted-foreground">Invoice not found.</SectionCard>
      )}
    </div>
  );
}

function download(dataUrl: string, filename: string) {
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = filename;
  link.click();
}

function InvoiceTemplate({ invoice, refEl }: { invoice: Invoice; refEl: Ref<HTMLDivElement> }) {
  return (
    <div id="tenant-platform-invoice-print" ref={refEl} className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-sm print:rounded-none print:border-0 print:shadow-none">
      <div className="h-1 w-full bg-gradient-to-r from-primary via-primary/60 to-transparent" />
      <div className="flex flex-wrap items-start justify-between gap-6 px-6 py-6 sm:px-8">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-primary-soft-foreground">Joan Healthcare OS</p>
          <h2 className="mt-3 text-4xl font-semibold tracking-tight text-foreground">Invoice</h2>
          <p className="mt-2 font-mono text-sm text-muted-foreground">{invoice.invoiceNumber}</p>
        </div>
        <div className="min-w-0 rounded-xl border border-border bg-background px-5 py-4 text-right">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Status</p>
          <div className="mt-2"><DashboardStatusBadge status={invoice.status} /></div>
        </div>
      </div>
      <div className="px-6 pb-8 sm:px-8">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Block title="Bill To" lines={[invoice.tenant?.name || invoice.billingName || "Hospital", invoice.billingEmail || invoice.tenant?.contactEmail || "", invoice.tenant?.slug ? `Tenant: ${invoice.tenant.slug}` : ""]} />
          <Block title="Plan / Service" lines={[invoice.plan?.name || invoice.tenant?.plan || "Platform service", invoice.plan?.supportLevel ? `Support: ${invoice.plan.supportLevel}` : "", invoice.periodStart ? `Period: ${formatDate(invoice.periodStart)} - ${formatDate(invoice.periodEnd)}` : ""]} />
          <Block title="Dates" lines={[`Issued: ${formatDate(invoice.issuedAt)}`, `Due: ${formatDate(invoice.dueAt)}`, invoice.paidAt ? `Paid: ${formatDate(invoice.paidAt)}` : ""]} />
        </div>

        <SectionCard title="Line Items" description="Platform billing charges for this period." className="mt-6" flush>
          <div className="overflow-x-auto">
          <Table className="min-w-[560px]">
            <TableHeader>
              <TableRow>
                <TableHead className="px-5 py-3">Description</TableHead>
                <TableHead className="px-5 py-3 text-right">Qty</TableHead>
                <TableHead className="px-5 py-3 text-right">Rate</TableHead>
                <TableHead className="px-5 py-3 text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoice.lineItems.length === 0 ? (
                <TableRow><TableCell colSpan={4} className="py-6 text-center text-muted-foreground">No line items recorded.</TableCell></TableRow>
              ) : invoice.lineItems.map((item, index) => (
                <TableRow key={`${item.description}-${index}`}>
                  <TableCell className="px-5 py-4"><p className="font-semibold">{item.description}</p><p className="text-xs text-muted-foreground">Platform billing item</p></TableCell>
                  <TableCell className="px-5 py-4 text-right font-semibold tabular-nums">{item.quantity}</TableCell>
                  <TableCell className="px-5 py-4 text-right font-semibold tabular-nums">{money(invoice.currency, item.unitPrice)}</TableCell>
                  <TableCell className="px-5 py-4 text-right font-bold tabular-nums">{money(invoice.currency, item.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
        </SectionCard>

        {invoice.notes && <SectionCard title="Notes" className="mt-6 text-sm text-muted-foreground">{invoice.notes}</SectionCard>}

        <div className="ml-auto mt-6 w-full max-w-sm">
          <DashboardDefinitionList items={[
            { label: "Subtotal", value: money(invoice.currency, invoice.subtotal), mono: true },
            { label: "Tax", value: money(invoice.currency, invoice.tax), mono: true },
            { label: "Paid", value: money(invoice.currency, invoice.amountPaid), mono: true },
          ]} />
          <div className="mt-3 flex items-center justify-between rounded-xl bg-foreground px-5 py-4 text-background">
            <span className="font-semibold">Total Due</span>
            <span className="text-2xl font-bold tabular-nums">{money(invoice.currency, invoice.amountDue)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Block({ title, lines }: { title: string; lines: string[] }) {
  return (
    <SectionCard title={title} className="min-w-0">
      <div className="space-y-1 text-sm font-medium text-foreground">
        {lines.filter(Boolean).map((line) => <p key={line}>{line}</p>)}
      </div>
    </SectionCard>
  );
}
