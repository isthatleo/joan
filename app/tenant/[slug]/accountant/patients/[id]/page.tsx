"use client";

import { PageHeader, SectionCard, StatCard } from "@/components/ui";
import { DashboardDefinitionList, DashboardStatusBadge } from "@/components/zyraos-dashboard";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CreditCard, Loader2, Receipt } from "lucide-react";

export default function AccountantPatientDetailPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const id = params?.id as string;
  const [patients, setPatients] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const [patientsRes, invoicesRes, paymentsRes] = await Promise.all([
        fetch(`/api/tenant/${slug}/accountant/patients`),
        fetch(`/api/tenant/${slug}/accountant/billing/invoices`),
        fetch(`/api/tenant/${slug}/accountant/payments`),
      ]);
      if (patientsRes.ok) setPatients(await patientsRes.json());
      if (invoicesRes.ok) {
        const payload = await invoicesRes.json();
        setInvoices(Array.isArray(payload) ? payload : payload.invoices || []);
      }
      if (paymentsRes.ok) setPayments(await paymentsRes.json());
      setLoading(false);
    };
    void load();
  }, [slug]);

  const patient = useMemo(() => patients.find((item) => item.id === id), [patients, id]);
  const patientInvoices = invoices.filter((item) => item.patientId === id);
  const patientPayments = payments.filter((item) => item.patientId === id);

  if (loading) return <div className="flex h-full items-center justify-center"><Loader2 className="size-5 animate-spin" /></div>;
  if (!patient) return <div className="text-sm text-muted-foreground">Patient account not found.</div>;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Patient Billing Detail"
        title="Patient Financial Account"
        subtitle="Account balances and recent billing activity for this patient."
        actions={
          <Link href={`/tenant/${slug}/accountant/patients`} className="rounded-lg border border-border p-2 hover:bg-muted" aria-label="Back to patient accounts"><ArrowLeft className="size-4" /></Link>
        }
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Outstanding" value={`$${patient.totalOutstanding.toFixed(2)}`} subtitle="Open balance" icon={Receipt} tone="warning" />
        <StatCard title="Paid" value={`$${patient.totalPaid.toFixed(2)}`} subtitle="Recorded payments" icon={CreditCard} tone="success" />
        <StatCard title="Invoices" value={patientInvoices.length} subtitle="Recent statements" tone="info" />
        <StatCard title="Payments" value={patientPayments.length} subtitle="Recent activity" tone="primary" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <SectionCard title="Account Summary" description="Contact and balance details.">
          <DashboardDefinitionList
            items={[
              { label: "Email", value: patient.email, mono: true },
              { label: "Phone", value: patient.phone || "-" },
              { label: "Outstanding", value: `$${patient.totalOutstanding.toFixed(2)}`, mono: true },
              { label: "Paid", value: `$${patient.totalPaid.toFixed(2)}`, mono: true },
            ]}
          />
        </SectionCard>
        <div className="grid min-w-0 gap-6 lg:col-span-2">
          <SectionCard title="Recent Invoices" description="Latest billing statements on this account.">
            <div className="grid gap-3 sm:grid-cols-2">
              {patientInvoices.length ? patientInvoices.map((invoice) => (
                <div key={invoice.id} className="flex flex-col gap-2 rounded-xl border border-border bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{invoice.invoiceNumber || invoice.id}</p>
                    <div className="mt-1"><DashboardStatusBadge status={String(invoice.status || "pending")} /></div>
                  </div>
                  <span className="font-mono text-sm font-medium tabular-nums">${Number(invoice.totalAmount || 0).toFixed(2)}</span>
                </div>
              )) : <p className="text-sm text-muted-foreground">No invoices found for this patient.</p>}
            </div>
          </SectionCard>
          <SectionCard title="Recent Payments" description="Latest receipts recorded for this account.">
            <div className="grid gap-3 sm:grid-cols-2">
              {patientPayments.length ? patientPayments.map((payment) => (
                <div key={payment.id} className="flex flex-col gap-2 rounded-xl border border-border bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-sm font-medium">{payment.id}</p>
                    <p className="text-xs capitalize text-muted-foreground">{String(payment.method || "").replace(/_/g, " ")}</p>
                  </div>
                  <span className="font-mono text-sm font-medium tabular-nums">${Number(payment.amount || 0).toFixed(2)}</span>
                </div>
              )) : <p className="text-sm text-muted-foreground">No payments found for this patient.</p>}
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
