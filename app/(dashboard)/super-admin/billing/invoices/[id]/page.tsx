"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Download, FileImage, Loader2, Printer } from "lucide-react";
import { PageHeader, SectionCard, StatusPill } from "@/components/ui";
import { toPng, toJpeg } from "html-to-image";
import jsPDF from "jspdf";

type Invoice = {
  id: string;
  invoiceNumber: string;
  status: string;
  currency: string;
  subtotal: string;
  tax: string;
  total: string;
  amountPaid: string;
  billingEmail?: string | null;
  billingName?: string | null;
  issuedAt: string;
  dueAt: string;
  paidAt?: string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
  lineItems: Array<{ description: string; quantity: number; unitPrice: string; total: string }>;
  tenant?: { name: string; slug: string; plan: string; contactEmail?: string | null } | null;
  plan?: { name: string; code: string; supportLevel: string } | null;
};

const money = (currency: string, value: string | number) =>
  new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(value || 0));

function statusTone(status: string): "success" | "warning" | "destructive" | "neutral" | "info" {
  const normalized = status.toLowerCase();
  if (normalized === "paid" || normalized === "settled") return "success";
  if (["open", "sent", "pending", "due"].includes(normalized)) return "warning";
  if (["overdue", "void", "voided", "failed"].includes(normalized)) return "destructive";
  if (normalized === "draft") return "neutral";
  return "info";
}

export default function PlatformInvoiceDetailsPage() {
  const params = useParams();
  const id = params?.id as string;
  const invoiceRef = useRef<HTMLDivElement>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/super-admin/billing/invoices/${id}`, { cache: "no-store", credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Failed to load invoice");
      setInvoice(data.invoice);
    } catch (err: any) {
      setError(err?.message || "Failed to load invoice");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { if (id) void load(); }, [id]);

  async function downloadPng() {
    if (!invoiceRef.current || !invoice) return;
    const dataUrl = await toPng(invoiceRef.current, { pixelRatio: 2, backgroundColor: "#ffffff" });
    download(dataUrl, `${invoice.invoiceNumber}.png`);
  }

  async function downloadJpg() {
    if (!invoiceRef.current || !invoice) return;
    const dataUrl = await toJpeg(invoiceRef.current, { quality: 0.95, pixelRatio: 2, backgroundColor: "#ffffff" });
    download(dataUrl, `${invoice.invoiceNumber}.jpg`);
  }

  async function downloadPdf() {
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

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0 print:hidden"
        eyebrow="PLATFORM / BILLING"
        title="Invoice Details"
        subtitle={invoice ? `Platform invoice ${invoice.invoiceNumber}` : "Printable platform invoice statement."}
        actions={
          <Link href="/super-admin/billing" className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground">
            <ArrowLeft className="size-4" /> Back to billing
          </Link>
        }
      />

      {loading ? (
        <div className="flex min-h-[420px] items-center justify-center rounded-2xl border border-border bg-card shadow-sm">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>
      ) : invoice ? (
        <>
          <SectionCard
            className="print:hidden"
            title="Export"
            description="Download or print the invoice statement."
            actions={
              <div className="flex flex-wrap gap-2">
                <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"><Printer className="size-4" /> Print</button>
                <button onClick={downloadPdf} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"><Download className="size-4" /> PDF</button>
                <button onClick={downloadPng} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"><FileImage className="size-4" /> PNG</button>
                <button onClick={downloadJpg} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground transition hover:bg-muted"><FileImage className="size-4" /> JPG</button>
              </div>
            }
          >
            <p className="text-sm text-muted-foreground">Use the controls above to save this statement in your preferred format.</p>
          </SectionCard>
          <InvoiceTemplate refEl={invoiceRef} invoice={invoice} />
        </>
      ) : null}
    </div>
  );
}

function download(dataUrl: string, filename: string) {
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = filename;
  link.click();
}

function InvoiceTemplate({ invoice, refEl }: { invoice: Invoice; refEl: React.RefObject<HTMLDivElement> }) {
  return (
    <div ref={refEl} className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm print:rounded-none print:border-0 print:shadow-none">
      <div className="h-1 w-full bg-gradient-to-r from-primary via-primary/60 to-transparent" />
      <div className="border-b border-border px-8 py-8 sm:px-10">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary-soft-foreground">Joan Healthcare OS</p>
            <h1 className="mt-3 text-4xl font-semibold tracking-tight text-foreground">Invoice</h1>
            <p className="mt-2 font-mono text-sm text-muted-foreground tabular-nums">{invoice.invoiceNumber}</p>
          </div>
          <div className="text-right">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Status</p>
            <div className="mt-2"><StatusPill tone={statusTone(invoice.status)} withDot>{invoice.status}</StatusPill></div>
          </div>
        </div>
      </div>
      <div className="px-8 py-8 sm:px-10">
        <div className="grid gap-4 md:grid-cols-3">
          <Block title="Bill To" lines={[invoice.tenant?.name || invoice.billingName || "Tenant", invoice.billingEmail || invoice.tenant?.contactEmail || "", invoice.tenant?.slug ? `Slug: ${invoice.tenant.slug}` : ""]} />
          <Block title="Plan" lines={[invoice.plan?.name || invoice.tenant?.plan || "Subscription", invoice.plan?.supportLevel ? `Support: ${invoice.plan.supportLevel}` : "", invoice.periodEnd ? `Period ends: ${new Date(invoice.periodEnd).toLocaleDateString()}` : ""]} />
          <Block title="Dates" lines={[`Issued: ${new Date(invoice.issuedAt).toLocaleDateString()}`, `Due: ${new Date(invoice.dueAt).toLocaleDateString()}`, invoice.paidAt ? `Paid: ${new Date(invoice.paidAt).toLocaleDateString()}` : ""]} />
        </div>
        <div className="mt-8 overflow-hidden rounded-xl border border-border">
          {(invoice.lineItems || []).map((item, index) => (
            <div key={`${item.description}-${index}`} className="grid grid-cols-[1fr_90px_120px] gap-4 border-b border-border bg-muted/20 p-4 last:border-b-0">
              <div>
                <p className="font-medium text-foreground">{item.description}</p>
                <p className="text-xs text-muted-foreground">Platform subscription service</p>
              </div>
              <p className="text-right font-medium tabular-nums text-foreground">{item.quantity}</p>
              <p className="text-right font-semibold tabular-nums text-foreground">{money(invoice.currency, item.total)}</p>
            </div>
          ))}
        </div>
        <div className="ml-auto mt-8 w-full max-w-sm space-y-3">
          <TotalRow label="Subtotal" value={money(invoice.currency, invoice.subtotal)} />
          <TotalRow label="Tax" value={money(invoice.currency, invoice.tax)} />
          <TotalRow label="Paid" value={money(invoice.currency, invoice.amountPaid)} />
          <div className="flex items-center justify-between rounded-xl bg-primary-soft px-5 py-4 text-primary-soft-foreground">
            <span className="text-sm font-semibold uppercase tracking-[0.12em]">Total Due</span>
            <span className="text-2xl font-semibold tabular-nums">{money(invoice.currency, Number(invoice.total) - Number(invoice.amountPaid || 0))}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Block({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div className="rounded-xl border border-border bg-muted/20 p-4">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">{title}</p>
      {lines.filter(Boolean).map((line) => <p key={line} className="text-sm font-medium text-foreground">{line}</p>)}
    </div>
  );
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return <div className="flex items-center justify-between px-5 text-sm"><span className="text-muted-foreground">{label}</span><span className="font-semibold tabular-nums text-foreground">{value}</span></div>;
}
