"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Building2, CheckCircle2, Loader2 } from "lucide-react";
import { Button, Input, PageHeader, SectionCard, Textarea } from "@/components/ui";
import { NativeSelect } from "@/components/ui/native-select";
import { useTenantPath } from "@/hooks/useTenantPath";

type DepartmentForm = {
  name: string;
  description: string;
  category: string;
  level: "major" | "minor" | "support";
  status: "excellent" | "good" | "warning" | "critical";
  beds: string;
  budget: string;
  equipmentCount: string;
  lastMaintenance: string;
};

const INITIAL_FORM: DepartmentForm = {
  name: "",
  description: "",
  category: "Clinical",
  level: "minor",
  status: "good",
  beds: "0",
  budget: "0",
  equipmentCount: "0",
  lastMaintenance: "",
};

export default function NewDepartmentPage() {
  const params = useParams();
  const router = useRouter();
  const tenantPath = useTenantPath();
  const slug = String(params?.slug || "");
  const [form, setForm] = useState<DepartmentForm>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (key: keyof DepartmentForm, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    if (!form.name.trim()) {
      setError("Department name is required.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`/api/tenant/${slug}/departments`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          beds: Number(form.beds || 0),
          budget: Number(form.budget || 0),
          equipmentCount: Number(form.equipmentCount || 0),
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to create department");
      router.push(tenantPath(`/departments/${data.departmentId}`));
    } catch (submitError: any) {
      setError(submitError?.message || "Failed to create department");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4 sm:space-y-6">
      <PageHeader
        eyebrow="Department Setup"
        title="Add Department"
        description="Create a tenant department with staffing, bed, budget, and readiness metadata."
        actions={
          <Button asChild variant="outline">
            <Link href={tenantPath("/departments")}>
              <ArrowLeft />
              Departments
            </Link>
          </Button>
        }
      />

      {error ? <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</div> : null}

      <SectionCard title="Department Profile" leadIcon={<Building2 className="size-4" />}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <label className="min-w-0 space-y-1 sm:col-span-2 xl:col-span-3">
            <span className="text-sm font-medium text-foreground">Department name</span>
            <Input value={form.name} onChange={(event) => update("name", event.target.value)} placeholder="e.g. Emergency, ICU, Radiology" className="h-10" />
          </label>
          <label className="min-w-0 space-y-1 sm:col-span-2 xl:col-span-3">
            <span className="text-sm font-medium text-foreground">Description</span>
            <Textarea value={form.description} onChange={(event) => update("description", event.target.value)} rows={4} className="min-h-24" />
          </label>
          <label className="min-w-0 space-y-1">
            <span className="text-sm font-medium text-foreground">Category</span>
            <NativeSelect value={form.category} onChange={(event) => update("category", event.target.value)} className="h-10 w-full">
              <option>Clinical</option>
              <option>Specialty</option>
              <option>Diagnostics</option>
              <option>Support</option>
              <option>Administration</option>
              <option>Operations</option>
            </NativeSelect>
          </label>
          <label className="min-w-0 space-y-1">
            <span className="text-sm font-medium text-foreground">Department level</span>
            <NativeSelect value={form.level} onChange={(event) => update("level", event.target.value as DepartmentForm["level"])} className="h-10 w-full">
              <option value="major">Major</option>
              <option value="minor">Minor</option>
              <option value="support">Support</option>
            </NativeSelect>
          </label>
          <label className="min-w-0 space-y-1">
            <span className="text-sm font-medium text-foreground">Status</span>
            <NativeSelect value={form.status} onChange={(event) => update("status", event.target.value as DepartmentForm["status"])} className="h-10 w-full">
              <option value="excellent">Excellent</option>
              <option value="good">Good</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </NativeSelect>
          </label>
          <label className="min-w-0 space-y-1">
            <span className="text-sm font-medium text-foreground">Beds</span>
            <Input type="number" min="0" value={form.beds} onChange={(event) => update("beds", event.target.value)} className="h-10 tabular-nums" />
          </label>
          <label className="min-w-0 space-y-1">
            <span className="text-sm font-medium text-foreground">Monthly budget</span>
            <Input type="number" min="0" value={form.budget} onChange={(event) => update("budget", event.target.value)} className="h-10 tabular-nums" />
          </label>
          <label className="min-w-0 space-y-1">
            <span className="text-sm font-medium text-foreground">Equipment count</span>
            <Input type="number" min="0" value={form.equipmentCount} onChange={(event) => update("equipmentCount", event.target.value)} className="h-10 tabular-nums" />
          </label>
          <label className="min-w-0 space-y-1">
            <span className="text-sm font-medium text-foreground">Last maintenance</span>
            <Input type="date" value={form.lastMaintenance} onChange={(event) => update("lastMaintenance", event.target.value)} className="h-10" />
          </label>
        </div>

        <div className="flex flex-col gap-2 border-t border-border pt-5 sm:flex-row sm:justify-end">
          <Button type="button" onClick={submit} disabled={submitting} size="lg" className="h-10">
            {submitting ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
            Create Department
          </Button>
        </div>
      </SectionCard>
    </div>
  );
}
