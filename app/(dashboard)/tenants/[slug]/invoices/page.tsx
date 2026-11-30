"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Plus,
  FileText,
  Download,
  MoreVertical,
  ChevronDown,
  Search,
  Filter,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill, Button } from "@/components/ui";

interface Invoice {
  id: string;
  patientId?: string;
  totalAmount: string;
  status: "paid" | "pending" | "overdue" | "cancelled";
  createdAt: string;
  updatedAt: string;
}

export default function TenantInvoicesPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    patientId: "",
    totalAmount: "",
    description: "",
  });

  useEffect(() => {
    fetchInvoices();
  }, [slug, filterStatus, searchTerm]);

  const fetchInvoices = async () => {
    try {
      setLoading(true);
      const url = new URL(`/api/tenants/${slug}/invoices`, window.location.origin);
      if (filterStatus !== "all") url.searchParams.set("status", filterStatus);
      if (searchTerm) url.searchParams.set("search", searchTerm);

      const res = await fetch(url.toString());
      if (!res.ok) throw new Error("Failed to fetch invoices");
      const data = await res.json();
      setInvoices(data.invoices || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load invoices");
    } finally {
      setLoading(false);
    }
  };

  const statusTone = (status: string): "success" | "warning" | "destructive" | "neutral" => {
    switch (status?.toLowerCase()) {
      case "paid":
        return "success";
      case "pending":
        return "warning";
      case "overdue":
        return "destructive";
      default:
        return "neutral";
    }
  };

  const formatCurrency = (amount: string | number) => {
    const num = typeof amount === "string" ? parseFloat(amount) : amount;
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(num);
  };

  const handleCreateInvoice = async () => {
    if (!createForm.totalAmount) {
      alert("Please enter invoice amount");
      return;
    }

    try {
      const res = await fetch(`/api/tenants/${slug}/invoices`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createForm),
      });

      if (res.ok) {
        setShowCreateModal(false);
        setCreateForm({ patientId: "", totalAmount: "", description: "" });
        fetchInvoices();
      }
    } catch (error) {
      console.error("Failed to create invoice:", error);
      alert("Failed to create invoice");
    }
  };

  const totalBilled = invoices.reduce((sum, invoice) => sum + Number(invoice.totalAmount || 0), 0);
  const paidTotal = invoices
    .filter((invoice) => invoice.status === "paid")
    .reduce((sum, invoice) => sum + Number(invoice.totalAmount || 0), 0);
  const outstandingTotal = totalBilled - paidTotal;

  if (error) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          className="mb-0"
          eyebrow="PLATFORM / BILLING"
          title="Invoices"
          subtitle="Manage tenant invoices and billing"
          actions={
            <Link href={`/tenants/${slug}`} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground shadow-sm transition hover:bg-muted">
              <ArrowLeft className="h-4 w-4" /> Back to Tenant
            </Link>
          }
        />
        <SectionCard className="p-8 text-center">
          <AlertCircle className="mx-auto mb-3 h-8 w-8 text-destructive" />
          <p className="mb-1 font-semibold text-foreground">Failed to Load Invoices</p>
          <p className="text-sm text-muted-foreground">{error}</p>
        </SectionCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        eyebrow="PLATFORM / BILLING"
        title="Invoices"
        subtitle="Manage tenant invoices and billing"
        actions={
          <>
            <Link href={`/tenants/${slug}`} className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-foreground shadow-sm transition hover:bg-muted">
              <ArrowLeft className="h-4 w-4" /> Back to Tenant
            </Link>
            <Button onClick={() => setShowCreateModal(true)} className="gap-2">
              <Plus className="h-4 w-4" /> Create Invoice
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard title="Total billed" value={formatCurrency(totalBilled)} subtitle="Loaded invoices" icon={FileText} tone="primary" />
        <StatCard title="Paid" value={formatCurrency(paidTotal)} subtitle="Settled invoices" icon={FileText} tone="success" />
        <StatCard title="Outstanding" value={formatCurrency(outstandingTotal)} subtitle="Unpaid balance" icon={FileText} tone="warning" />
      </div>

      <SectionCard>
        <div className="flex flex-col gap-3 md:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search invoices..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-10 w-full rounded-lg border border-border bg-background pl-10 pr-3 text-sm text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
          </div>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="h-10 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:border-primary focus:outline-none"
          >
            <option value="all">All Status</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
            <option value="overdue">Overdue</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </SectionCard>

      <SectionCard
        title="Invoice Ledger"
        description={loading ? "Loading..." : `${invoices.length} invoice${invoices.length !== 1 ? "s" : ""}`}
        flush
      >
        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : invoices.length === 0 ? (
          <div className="py-8 text-center">
            <FileText className="mx-auto mb-2 h-8 w-8 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">No invoices found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Invoice ID</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Amount</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">Date</th>
                  <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {invoices.map((invoice) => (
                  <tr key={invoice.id} className="transition hover:bg-muted/30">
                    <td className="px-4 py-3 font-mono text-sm tabular-nums text-foreground">INV-{invoice.id.slice(0, 8)}</td>
                    <td className="px-4 py-3 font-semibold tabular-nums text-foreground">{formatCurrency(invoice.totalAmount)}</td>
                    <td className="px-4 py-3">
                      <StatusPill tone={statusTone(invoice.status)} withDot>
                        {invoice.status.charAt(0).toUpperCase() + invoice.status.slice(1)}
                      </StatusPill>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{new Date(invoice.createdAt).toLocaleDateString()}</td>
                    <td className="px-4 py-3 text-right">
                      <button className="rounded-lg p-2 transition hover:bg-muted">
                        <MoreVertical className="h-4 w-4 text-muted-foreground" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Create Invoice Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-card border border-border rounded-2xl w-full max-w-md max-h-[90vh] overflow-hidden flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">Create Invoice</h2>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1.5">Amount</label>
                  <input
                    type="number"
                    step="0.01"
                    value={createForm.totalAmount}
                    onChange={(e) => setCreateForm({ ...createForm, totalAmount: e.target.value })}
                    placeholder="0.00"
                    className="w-full h-10 px-3 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-none focus:border-orange-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1.5">Description</label>
                  <textarea
                    value={createForm.description}
                    onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                    placeholder="Invoice description..."
                    className="w-full h-24 px-3 py-2 rounded-lg border border-border bg-background text-sm text-foreground focus:outline-none focus:border-orange-300 resize-none"
                  />
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-border flex items-center justify-end gap-2">
              <Button variant="outline" onClick={() => setShowCreateModal(false)}>
                Cancel
              </Button>
              <Button onClick={handleCreateInvoice}>Create Invoice</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

