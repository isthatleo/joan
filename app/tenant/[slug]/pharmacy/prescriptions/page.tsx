"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Loader2, Plus, RefreshCw, Search, ShieldAlert, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatCard } from "@/components/StatCard";
import { StatusPill } from "@/components/StatusPill";
type PatientOption = { id: string; fullName: string; phone?: string | null; mrn?: string | null };
type InventoryOption = { id: string; name: string; genericName: string; dosage: string; stock: number; unitPrice: number };
type Prescription = { id: string; patientName: string; doctorName: string; patientId: string; status: string; priority: string; createdAt: string; billing?: { invoiceId: string; totalAmount: number; amountDue: number; paidAmount: number; currency: string; status: string; clearedForTakeHomeDispense: boolean } | null; medications: Array<{ medicationId: string; name: string; dosage: string; quantity: number; instructions: string }> };

type PrescriptionPayload = { prescriptions: Prescription[]; stats: { total: number; pending: number; dispensing: number; filled: number; partiallyFilled: number; urgent: number } };

export default function PharmacyPrescriptionsPage() {
  const [data, setData] = useState<PrescriptionPayload | null>(null);
  const [patients, setPatients] = useState<PatientOption[]>([]);
  const [inventory, setInventory] = useState<InventoryOption[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [priority, setPriority] = useState("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showComposer, setShowComposer] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ patientId: "", prescribedBy: "", priority: "routine", notes: "", medicationId: "", quantity: 1, instructions: "" });

  const fetchPage = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    try {
      const [rxRes, patientsRes, medsRes] = await Promise.all([
        fetch(`/api/pharmacy/prescriptions?search=${encodeURIComponent(search)}&status=${status}&priority=${priority}`, { cache: "no-store" }),
        fetch("/api/pharmacy/patients", { cache: "no-store" }),
        fetch("/api/pharmacy/medications", { cache: "no-store" }),
      ]);
      if (rxRes.ok) setData(await rxRes.json());
      if (patientsRes.ok) setPatients((await patientsRes.json()).patients || []);
      if (medsRes.ok) setInventory(await medsRes.json());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchPage();
  }, [status, priority]);

  const selectedMedication = useMemo(() => inventory.find((item) => item.id === form.medicationId) || null, [inventory, form.medicationId]);
  const formatCurrency = (value: number, currency = "USD") =>
    new Intl.NumberFormat("en-US", { style: "currency", currency }).format(value || 0);

  const filteredPrescriptions = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (data?.prescriptions || []).filter((item) =>
      !term ||
      item.patientName.toLowerCase().includes(term) ||
      item.doctorName.toLowerCase().includes(term) ||
      item.id.toLowerCase().includes(term) ||
      item.medications.some((med) => med.name.toLowerCase().includes(term))
    );
  }, [data, search]);

  const handleCreate = async () => {
    if (!form.patientId || !selectedMedication) return;
    setSubmitting(true);
    try {
      await fetch("/api/pharmacy/prescriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: form.patientId,
          prescribedBy: form.prescribedBy || "Pharmacy intake",
          priority: form.priority,
          notes: form.notes,
          medications: [{
            medicationId: selectedMedication.id,
            name: selectedMedication.name,
            genericName: selectedMedication.genericName,
            dosage: selectedMedication.dosage,
            quantity: form.quantity,
            instructions: form.instructions,
          }],
        }),
      });
      setShowComposer(false);
      setForm({ patientId: "", prescribedBy: "", priority: "routine", notes: "", medicationId: "", quantity: 1, instructions: "" });
      await fetchPage(true);
    } finally {
      setSubmitting(false);
    }
  };

  const updateStatus = async (id: string, action: string) => {
    await fetch(`/api/pharmacy/prescriptions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    await fetchPage(true);
  };

  const prescriptionTone = (value: string): "success" | "warning" | "info" | "destructive" | "neutral" => {
    const normalized = value.toLowerCase();
    if (normalized.includes("fill") || normalized.includes("complete")) return "success";
    if (normalized.includes("dispens") || normalized.includes("partial")) return "info";
    if (normalized.includes("cancel")) return "destructive";
    if (normalized.includes("pending")) return "warning";
    return "neutral";
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Pharmacy Queue"
        title="Prescriptions"
        subtitle="Validate, prioritise, and fulfil medication orders against live stock."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => fetchPage(true)}>
              <RefreshCw className={refreshing ? "animate-spin" : undefined} />
              Refresh
            </Button>
            <Button size="sm" onClick={() => setShowComposer((value) => !value)}>
              <Plus />
              New Prescription
            </Button>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard title="Total" value={data?.stats.total ?? 0} tone="primary" />
        <StatCard title="Pending" value={data?.stats.pending ?? 0} tone="warning" />
        <StatCard title="Dispensing" value={data?.stats.dispensing ?? 0} tone="info" />
        <StatCard title="Urgent" value={data?.stats.urgent ?? 0} tone="destructive" />
      </div>

      <SectionCard title="Queue filters" description="Search the queue and narrow by status or priority.">
        <div className="grid gap-3 lg:grid-cols-[1fr_180px_180px]">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient, doctor, prescription, medication"
              className="h-11 pl-10"
            />
          </label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filter by status"
            className="h-11 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none"
          >
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="dispensing">Dispensing</option>
            <option value="filled">Filled</option>
            <option value="partially-filled">Partially filled</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            aria-label="Filter by priority"
            className="h-11 rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none"
          >
            <option value="all">All priorities</option>
            <option value="routine">Routine</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>
      </SectionCard>

      {showComposer && (
        <SectionCard title="New prescription" description="Record the order details and initial medication line.">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <div className="space-y-2">
              <Label htmlFor="patientId">Patient</Label>
              <select
                id="patientId"
                value={form.patientId}
                onChange={(e) => setForm((s) => ({ ...s, patientId: e.target.value }))}
                className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none"
              >
                <option value="">Select patient</option>
                {patients.map((patient) => <option key={patient.id} value={patient.id}>{patient.fullName}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="prescribedBy">Prescriber</Label>
              <Input id="prescribedBy" value={form.prescribedBy} onChange={(e) => setForm((s) => ({ ...s, prescribedBy: e.target.value }))} placeholder="Prescriber name" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="medicationId">Medication</Label>
              <select
                id="medicationId"
                value={form.medicationId}
                onChange={(e) => setForm((s) => ({ ...s, medicationId: e.target.value }))}
                className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none"
              >
                <option value="">Select medication</option>
                {inventory.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.stock} in stock)</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="quantity">Quantity</Label>
              <Input
                id="quantity"
                type="number"
                min={1}
                value={form.quantity}
                onChange={(e) => setForm((s) => ({ ...s, quantity: Number(e.target.value) || 1 }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="priority">Priority</Label>
              <select
                id="priority"
                value={form.priority}
                onChange={(e) => setForm((s) => ({ ...s, priority: e.target.value }))}
                className="h-11 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none"
              >
                <option value="routine">Routine</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="instructions">Instructions</Label>
              <Input id="instructions" value={form.instructions} onChange={(e) => setForm((s) => ({ ...s, instructions: e.target.value }))} placeholder="Instructions" />
            </div>
            <div className="space-y-2 md:col-span-2 xl:col-span-4">
              <Label htmlFor="notes">Pharmacy notes</Label>
              <Input id="notes" value={form.notes} onChange={(e) => setForm((s) => ({ ...s, notes: e.target.value }))} placeholder="Pharmacy notes" />
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShowComposer(false)}>Close</Button>
            <Button disabled={submitting || !form.patientId || !form.medicationId} onClick={handleCreate}>
              {submitting ? "Saving..." : "Create"}
            </Button>
          </div>
        </SectionCard>
      )}

      <SectionCard title="Prescription queue" description="Medication orders awaiting review and fulfilment." flush>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase tracking-[0.2em] text-muted-foreground">
              <tr><th className="px-4 py-3">Prescription</th><th className="px-4 py-3">Patient</th><th className="px-4 py-3">Medications</th><th className="px-4 py-3">Billing</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? <tr><td colSpan={6} className="px-4 py-10 text-center"><Loader2 className="mx-auto size-5 animate-spin text-primary" /></td></tr> : null}
              {!loading && filteredPrescriptions.map((item) => (
                <tr key={item.id} className="align-top">
                  <td className="px-4 py-4"><p className="font-medium text-foreground">#{item.id.slice(-6)}</p><p className="text-xs text-muted-foreground">{new Date(item.createdAt).toLocaleString()}</p></td>
                  <td className="px-4 py-4"><p className="font-medium text-foreground">{item.patientName}</p><p className="text-xs text-muted-foreground">{item.doctorName}</p></td>
                  <td className="px-4 py-4"><div className="space-y-1">{item.medications.slice(0, 2).map((med) => <p key={med.medicationId} className="text-xs text-muted-foreground">{med.name} - {med.quantity} units</p>)}</div></td>
                  <td className="px-4 py-4">
                    <div className="space-y-1 text-xs">
                      <p className="font-medium text-foreground">Due {formatCurrency(item.billing?.amountDue ?? 0, item.billing?.currency || "USD")}</p>
                      <p className={item.billing?.clearedForTakeHomeDispense ? "font-medium text-success-soft-foreground" : "font-medium text-warning-soft-foreground"}>
                        {item.billing?.clearedForTakeHomeDispense ? "Cleared for take-home dispense" : "Checkout pending"}
                      </p>
                    </div>
                  </td>
                  <td className="px-4 py-4">
                    <div className="space-y-2">
                      <StatusPill tone={prescriptionTone(item.status)}>{item.status}</StatusPill>
                      {item.priority === "urgent" ? (
                        <div className="flex items-center gap-1 text-xs text-destructive-soft-foreground">
                          <ShieldAlert className="size-3.5" />
                          Urgent
                        </div>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" onClick={() => updateStatus(item.id, "start-dispensing")}>Start</Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={!item.billing?.clearedForTakeHomeDispense}
                        onClick={() => updateStatus(item.id, "fill")}
                        className="border-success/30 bg-success-soft text-success-soft-foreground hover:bg-success/20"
                      >
                        <CheckCircle2 />
                        Fill
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => updateStatus(item.id, "cancel")}
                        className="border-destructive/30 bg-destructive-soft text-destructive-soft-foreground hover:bg-destructive/20"
                      >
                        <XCircle />
                        Cancel
                      </Button>
                    </div>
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
