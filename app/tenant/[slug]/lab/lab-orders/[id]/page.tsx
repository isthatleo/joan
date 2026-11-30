"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { withTenantPrefix } from "@/lib/tenant-routing";
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Loader2,
  MapPin,
  Microscope,
  RefreshCw,
  Upload,
} from "lucide-react";
import { useAuthStore } from "@/stores/auth";
import { PageHeader, SectionCard, StatusPill } from "@/components/ui";
import { DashboardDefinitionList } from "@/components/zyraos-dashboard";

function formatDate(value?: string) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString();
}

function statusTone(status: string) {
  const value = String(status || "").toLowerCase();
  if (value === "completed") return "success" as const;
  if (value === "in-progress" || value === "collected") return "info" as const;
  if (value === "cancelled") return "neutral" as const;
  return "warning" as const;
}

function priorityTone(priority: string) {
  const value = String(priority || "").toLowerCase();
  if (value === "critical" || value === "stat") return "destructive" as const;
  if (value === "urgent") return "warning" as const;
  return "neutral" as const;
}

export default function LabOrderDetailPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const id = params?.id as string;
  const hostname = typeof window !== "undefined" ? window.location.hostname : null;
  const path = (value: string) => withTenantPrefix(value, slug, hostname);
  const { user } = useAuthStore();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const order = useMemo(() => orders.find((item) => item.id === id) || null, [orders, id]);

  const load = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const res = await fetch(`/api/tenant/${slug}/lab?status=all&limit=250`, { cache: "no-store" });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.error || "Failed to load lab order");
      setOrders(Array.isArray(payload?.orders) ? payload.orders : []);
    } catch (loadError: any) {
      setError(loadError?.message || "Failed to load lab order");
      setOrders([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (slug && id) load();
  }, [slug, id]);

  const isLabTechnician = user?.role === "lab_technician";
  const isHospitalAdmin = user?.role === "hospital_admin";

  if (loading) {
    return <div className="flex min-h-[50vh] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  if (!order) {
    return (
      <div className="flex flex-col gap-6">
        <Link href={path("/lab")} className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition hover:text-primary"><ArrowLeft className="h-4 w-4" />Back to lab operations</Link>
        <PageHeader eyebrow="Laboratory Workflow" title="Lab order not found" subtitle="The requested order is not available in this workspace." className="mb-0" />
      {error && <div className="rounded-xl border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-soft-foreground">{error}</div>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Link href={path("/lab")} className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition hover:text-primary"><ArrowLeft className="h-4 w-4" />Back to lab operations</Link>
      <PageHeader
        eyebrow={isHospitalAdmin ? "Hospital Admin Order Detail" : "Lab Technician Order Detail"}
        title={order.testName}
        subtitle={`Code ${order.testCode || "-"} • ${order.category}`}
        className="mb-0"
        actions={
          <>
            <button onClick={() => load(true)} disabled={refreshing} className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground transition hover:bg-muted disabled:opacity-60"><RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />Refresh</button>
            {order.result?.id && (
              <Link href={path(`/lab/lab-results/${order.result.id}`)} className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3.5 py-2 text-sm font-medium text-foreground transition hover:bg-muted"><Microscope className="h-4 w-4" />View Result</Link>
            )}
            {isLabTechnician && !order.result?.id && (
              <Link href={path(`/lab/lab-results/upload?orderId=${order.id}`)} className="inline-flex items-center gap-2 rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90"><Upload className="h-4 w-4" />Upload Results</Link>
            )}
          </>
        }
      />

      {error && <div className="rounded-xl border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-soft-foreground">{error}</div>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SectionCard title="Patient" description="Authorized order association."><p className="font-medium text-foreground">{order.patientName}</p><p className="mt-1 text-xs text-muted-foreground">{order.patientPhone || order.patientEmail || "No contact"}</p></SectionCard>
        <SectionCard title="Doctor" description="Ordering clinician."><p className="font-medium text-foreground">{order.doctorName || "-"}</p></SectionCard>
        <SectionCard title="Status" description="Current processing state."><StatusPill tone={statusTone(order.status)} withDot>{String(order.status || "pending").replace("-", " ")}</StatusPill></SectionCard>
        <SectionCard title="Priority" description="Assigned handling priority."><StatusPill tone={priorityTone(order.priority)} withDot>{order.priority}</StatusPill></SectionCard>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Timeline" description="Order lifecycle timestamps." leadIcon={<CalendarClock className="h-4 w-4" />}>
          <DashboardDefinitionList items={[
            { label: "Ordered", value: formatDate(order.orderedAt) },
            { label: "Collected", value: formatDate(order.collectedAt) },
            { label: "Completed", value: formatDate(order.completedAt) },
            { label: "Due", value: <span className={order.overdue ? "font-medium text-destructive" : ""}>{formatDate(order.dueDate)}</span> },
            ...(typeof order.turnaroundHours === "number" ? [{ label: "Turnaround", value: `${order.turnaroundHours}h`, mono: true }] : []),
          ]} />
        </SectionCard>
        <SectionCard title="Location and notes" description="Lab location and order context." leadIcon={<MapPin className="h-4 w-4" />}>
          <DashboardDefinitionList items={[
            { label: "Location", value: order.labLocation || "Main Laboratory" },
            { label: "Notes", value: <span className="whitespace-pre-wrap">{order.notes || "No order notes added."}</span> },
          ]} />
        </SectionCard>
      </div>

      {order.result ? (
        <div className="flex items-start gap-3 rounded-2xl border border-success/30 bg-success-soft p-4 text-sm text-success-soft-foreground">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="flex items-center gap-2"><p className="font-medium">Result available</p><StatusPill tone="success" withDot>Attached</StatusPill></div>
            <p className="mt-1">{order.result.summary || "A result has been attached to this lab order."}</p>
            {order.result.fileUrl && <a href={order.result.fileUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex font-semibold hover:underline">Open result file</a>}
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3 rounded-2xl border border-warning/30 bg-warning-soft p-4 text-sm text-warning-soft-foreground">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="flex items-center gap-2"><p className="font-medium">Result pending</p><StatusPill tone="warning" withDot>Open</StatusPill></div>
            <p className="mt-1">
              {isHospitalAdmin
                ? "Hospital admins can monitor this order, but lab technicians are responsible for uploading results."
                : "Upload results once the lab analysis is complete."}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
