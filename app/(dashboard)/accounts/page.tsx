"use client";
import { AlertCircle, FileText, Receipt } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";
import { useInvoices } from "@/hooks/use-queries";

export default function BillingPage() {
  const { data: invoices, isLoading } = useInvoices();

  if (isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <div className="rounded-xl border border-border bg-card px-5 py-4 text-sm text-muted-foreground shadow-sm">
          Loading...
        </div>
      </div>
    );
  }

  const totalRevenue = invoices?.reduce((sum: number, inv: any) => sum + parseFloat(inv.totalAmount || 0), 0) || 0;
  const outstanding = invoices?.filter((inv: any) => inv.status !== "paid").length || 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="ADMINISTRATION / FINANCE"
        title="Billing"
        subtitle="Invoice activity and outstanding account balances"
        className="mb-0"
      />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard
          title="Total Revenue"
          value={`$${totalRevenue.toFixed(2)}`}
          icon={Receipt}
          tone="success"
        />
        <StatCard
          title="Outstanding"
          value={outstanding}
          subtitle="Invoices awaiting settlement"
          icon={AlertCircle}
          tone="warning"
        />
        <StatCard
          title="Invoices"
          value={invoices?.length || 0}
          icon={FileText}
          tone="info"
        />
      </div>

      <SectionCard title="Invoice Ledger" description="Billing records" flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y border-border bg-muted/40">
              <tr className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <th className="px-5 py-3 text-left">Invoice ID</th>
                <th className="px-5 py-3 text-left">Patient</th>
                <th className="px-5 py-3 text-right">Amount</th>
                <th className="px-5 py-3 text-left">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {invoices?.map((inv: any) => (
                <tr key={inv.id} className="transition-colors hover:bg-muted/30">
                  <td className="px-5 py-3 font-mono text-xs tabular-nums text-foreground">{inv.id}</td>
                  <td className="px-5 py-3 text-muted-foreground">{inv.patientId}</td>
                  <td className="px-5 py-3 text-right font-medium tabular-nums text-foreground">
                    ${parseFloat(inv.totalAmount || 0).toFixed(2)}
                  </td>
                  <td className="px-5 py-3">
                    <StatusPill tone={inv.status === "paid" ? "success" : "warning"} withDot>
                      {inv.status}
                    </StatusPill>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
