"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CreditCard, FileText, Loader2, Plus, Printer, RefreshCw } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

type Invoice = {
  id: string;
  invoiceNumber: string;
  status: string;
  currency: string;
  total: string;
  amountPaid: string;
  dueAt: string;
  issuedAt: string;
  billingEmail?: string | null;
  billingName?: string | null;
  lineItems: Array<{ description: string; quantity: number; unitPrice: string; total: string }>;
  tenant?: { name: string; slug: string; plan: string } | null;
  plan?: { name: string; code: string } | null;
};

const money = (currency: string, value: string | number) =>
  new Intl.NumberFormat(undefined, { style: "currency", currency, maximumFractionDigits: 2 }).format(Number(value || 0));

function invoiceTone(status: string): "success" | "warning" | "destructive" | "neutral" | "info" {
  const normalized = status.toLowerCase();
  if (normalized === "paid" || normalized === "settled") return "success";
  if (["open", "sent", "pending", "due"].includes(normalized)) return "warning";
  if (["overdue", "void", "voided", "failed"].includes(normalized)) return "destructive";
  if (normalized === "draft") return "neutral";
  return "info";
}

export default function SuperAdminBillingPage() {
  const [payload, setPayload] = useState<any>(null);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    setRefreshing(true);
    setError("");
    try {
      const res = await fetch("/api/super-admin/billing", { cache: "no-store", credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Failed to load billing");
      setPayload(data);
      setSelected((current) => current || data.invoices?.[0] || null);
    } catch (err: any) {
      setError(err?.message || "Failed to load billing");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const invoices: Invoice[] = payload?.invoices || [];
  const stats = payload?.stats || {};
  const totals = useMemo(() => ({
    billed: money("USD", stats.totalBilled || 0),
    paid: money("USD", stats.totalPaid || 0),
  }), [stats]);

  async function updateInvoice(id: string, status: string, total: string) {
    const amountPaid = status === "paid" ? Number(total || 0) : 0;
    const res = await fetch(`/api/super-admin/billing/invoices/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status, amountPaid }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(data?.error || "Failed to update invoice");
      return;
    }
    await load();
    setSelected(data.invoice);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        eyebrow="PLATFORM / BILLING"
        title="Billing & Invoices"
        subtitle="Manage tenant subscriptions, platform invoices, payment status, and printable invoice templates."
        actions={
          <>
            <Link href="/super-admin/billing/new" className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90">
              <Plus className="size-4" /> Create Invoice
            </Link>
            <button onClick={load} disabled={refreshing} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-medium text-foreground shadow-sm transition hover:bg-muted disabled:opacity-60">
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} /> Refresh
            </button>
          </>
        }
      />

      {error && <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div>}
      {loading ? (
        <div className="flex min-h-[420px] items-center justify-center rounded-2xl border border-border bg-card shadow-sm">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <StatCard title="Invoices" value={stats.invoices || 0} subtitle="Platform invoice records" icon={FileText} tone="primary" />
            <StatCard title="Open" value={stats.open || 0} subtitle="Awaiting payment" icon={CreditCard} tone="warning" />
            <StatCard title="Billed" value={totals.billed} subtitle="Total platform billing" icon={CreditCard} tone="info" />
            <StatCard title="Paid" value={totals.paid} subtitle="Collected revenue" icon={CreditCard} tone="success" />
          </div>

          <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
            <SectionCard title="Invoice Register" description="Platform invoices and payment status." flush>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-border bg-muted/50 text-[11px] uppercase tracking-[0.12em] text-muted-foreground">
                    <tr><th className="px-4 py-3 text-left">Invoice</th><th className="px-4 py-3 text-left">Tenant</th><th className="px-4 py-3 text-left">Due</th><th className="px-4 py-3 text-left">Total</th><th className="px-4 py-3 text-left">Status</th><th className="px-4 py-3 text-left">Actions</th></tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {invoices.map((invoice) => (
                      <tr key={invoice.id} className="transition-colors hover:bg-muted/40">
                        <td className="px-4 py-3 font-semibold tabular-nums">{invoice.invoiceNumber}</td>
                        <td className="px-4 py-3">{invoice.tenant?.name || invoice.billingName || "Unknown"}</td>
                        <td className="px-4 py-3 text-muted-foreground tabular-nums">{new Date(invoice.dueAt).toLocaleDateString()}</td>
                        <td className="px-4 py-3 font-medium tabular-nums">{money(invoice.currency, invoice.total)}</td>
                        <td className="px-4 py-3"><StatusPill tone={invoiceTone(invoice.status)} withDot>{invoice.status}</StatusPill></td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
                            <button onClick={() => setSelected(invoice)} className="text-primary hover:underline">Preview</button>
                            <Link href={`/super-admin/billing/invoices/${invoice.id}`} className="text-primary hover:underline">Details</Link>
                            <button onClick={() => updateInvoice(invoice.id, "paid", invoice.total)} className="text-success-soft-foreground hover:underline">Mark paid</button>
                            <button onClick={() => updateInvoice(invoice.id, "void", invoice.total)} className="text-destructive hover:underline">Void</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>

            <div id="invoice-template">
              <SectionCard
                title="Invoice Preview"
                description="Print-ready platform invoice template."
                actions={selected ? (
                  <button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-foreground print:hidden">
                    <Printer className="size-4" /> Print
                  </button>
                ) : undefined}
              >
                {selected ? (
                  <PrintableInvoice invoice={selected} />
                ) : (
                  <p className="text-sm text-muted-foreground">Select an invoice to preview and print.</p>
                )}
              </SectionCard>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function PrintableInvoice({ invoice }: { invoice: Invoice }) {
  return (
    <div className="text-sm">
      <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary-soft-foreground">Joan Healthcare OS</p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">Invoice</h2>
          <p className="mt-1 font-mono text-xs text-muted-foreground tabular-nums">{invoice.invoiceNumber}</p>
        </div>
        <div className="text-right">
          <StatusPill tone={invoiceTone(invoice.status)} withDot>{invoice.status}</StatusPill>
          <p className="mt-2 text-xs text-muted-foreground">Platform subscription billing</p>
        </div>
      </div>
      <div className="my-4 grid grid-cols-2 gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Bill to</p>
          <p className="mt-1 font-medium text-foreground">{invoice.tenant?.name || invoice.billingName}</p>
          <p className="text-muted-foreground">{invoice.billingEmail}</p>
        </div>
        <div className="space-y-1 text-right text-xs text-muted-foreground tabular-nums">
          <p>Issued: {new Date(invoice.issuedAt).toLocaleDateString()}</p>
          <p>Due: {new Date(invoice.dueAt).toLocaleDateString()}</p>
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-border">
        {(invoice.lineItems || []).map((item, index) => (
          <div key={`${item.description}-${index}`} className="flex justify-between gap-3 border-b border-border bg-muted/20 p-3 last:border-b-0">
            <div>
              <p className="font-medium text-foreground">{item.description}</p>
              <p className="text-xs text-muted-foreground tabular-nums">Qty {item.quantity} × {money(invoice.currency, item.unitPrice)}</p>
            </div>
            <p className="font-semibold tabular-nums text-foreground">{money(invoice.currency, item.total)}</p>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-end gap-4 border-t border-border pt-4">
        <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Total</span>
        <span className="text-lg font-semibold tabular-nums text-foreground">{money(invoice.currency, invoice.total)}</span>
      </div>
    </div>
  );
}
