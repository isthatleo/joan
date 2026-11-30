"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams, useRouter } from "next/navigation";
import { withTenantPrefix } from "@/lib/tenant-routing";
import { ArrowLeft, Cpu, FileUp, Loader2, Save, UploadCloud } from "lucide-react";
import { PageHeader, SectionCard, StatusPill } from "@/components/ui";

export default function LabResultUploadPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const slug = params?.slug as string;
  const hostname = typeof window !== "undefined" ? window.location.hostname : null;
  const path = (value: string) => withTenantPrefix(value, slug, hostname);
  const [orders, setOrders] = useState<any[]>([]);
  const [deviceData, setDeviceData] = useState<{ devices: any[]; pendingResults: any[] }>({ devices: [], pendingResults: [] });
  const [saving, setSaving] = useState(false);
  const [loadingDevices, setLoadingDevices] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [form, setForm] = useState({ orderId: searchParams?.get("orderId") || "", summary: "", notes: "", interpretation: "", findings: [{ key: "", value: "" }] as Array<{ key: string; value: string }>, deviceResultId: "" });

  useEffect(() => {
    (async () => {
      // Corrected API endpoint and fetching logic for unfilled orders
      const [inProgressRes, pendingRes, devicesRes] = await Promise.all([
        fetch(`/api/tenant/${slug}/lab?status=in-progress&limit=250`, { cache: "no-store" }),
        fetch(`/api/tenant/${slug}/lab?status=pending&limit=250`, { cache: "no-store" }),
        fetch(`/api/lab/device-results?slug=${slug}`, { cache: "no-store" }),
      ]);
      const inProgressOrders = inProgressRes.ok ? (await inProgressRes.json()).orders || [] : [];
      const pendingOrders = pendingRes.ok ? (await pendingRes.json()).orders || [] : [];
      const devices = devicesRes.ok ? await devicesRes.json() : { devices: [], pendingResults: [] };

      // Combine and filter out orders that already have results
      const unfilledOrders = [...inProgressOrders, ...pendingOrders].filter((order) => !order.result?.id);
      setOrders(unfilledOrders);
      setDeviceData({ devices: devices.devices || [], pendingResults: devices.pendingResults || [] });
      setLoadingDevices(false);
    })();
  }, [slug]);

  const matchingDeviceResult = useMemo(() => deviceData.pendingResults.find((item) => String(item.labOrderId || "") === String(form.orderId || "")), [deviceData.pendingResults, form.orderId]);

  useEffect(() => {
    if (!matchingDeviceResult || form.summary) return;
    importDeviceResult(matchingDeviceResult);
  }, [matchingDeviceResult]);

  const importDeviceResult = (deviceResult: any) => {
    const values = deviceResult.values && typeof deviceResult.values === "object" ? Object.entries(deviceResult.values) : [];
    setForm((current) => ({
      ...current,
      orderId: String(deviceResult.labOrderId || current.orderId || ""),
      summary: String(deviceResult.summary || current.summary || ""),
      notes: String(deviceResult.notes || current.notes || ""),
      interpretation: String(deviceResult.interpretation || current.interpretation || ""),
      deviceResultId: String(deviceResult.id || ""),
      findings: values.length ? values.map(([key, value]) => ({ key, value: String(value ?? "") })) : current.findings,
    }));
  };

  const submit = async () => {
    setSaving(true);
    const values = form.findings.reduce((acc, item) => {
      if (item.key.trim()) acc[item.key.trim()] = item.value.trim();
      return acc;
    }, {} as Record<string, string>);
    const payload = new FormData();
    payload.set("labOrderId", form.orderId);
    payload.set("deviceResultId", form.deviceResultId || "");
    payload.set("resultData", JSON.stringify({
      summary: form.summary,
      notes: form.notes,
      interpretation: form.interpretation,
      values,
      status: "reviewed",
      importedFromDevice: Boolean(form.deviceResultId),
    }));
    if (selectedFile) payload.set("file", selectedFile);

    const res = await fetch(`/api/lab/results`, { method: "POST", body: payload });
    setSaving(false);
    if (res.ok) {
      const result = await res.json();
      if (form.deviceResultId) {
        await fetch(`/api/lab/device-results/${form.deviceResultId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug, status: "imported" }),
        });
      }
      router.push(path(`/lab/lab-results/${result.id}`));
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <Link href={path("/lab/lab-results")} className="inline-flex w-fit items-center gap-2 text-sm text-muted-foreground transition hover:text-primary"><ArrowLeft className="h-4 w-4" />Back to results</Link>
      <PageHeader
        eyebrow="Result Capture"
        title="Upload Result"
        subtitle="Capture technician findings, attach a local file, or import pending results from connected analyzers."
        className="mb-0"
      />

      <div className="flex flex-col gap-6">
        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
          <SectionCard title="Finding Entry" description="Select an order, attach a file, and record structured values." leadIcon={<UploadCloud className="h-4 w-4" />}>
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <select value={form.orderId} onChange={(e) => setForm({ ...form, orderId: e.target.value })} className="h-10 rounded-lg border border-border bg-background px-3 text-sm">
                  <option value="">Select lab order</option>
                  {orders.map((order) => (
                    <option key={order.id} value={order.id}>
                      {order.patientName} - {order.testName} ({order.status.replace('-', ' ')})
                    </option>
                  ))}
                </select>
                <label className="flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm text-foreground"><UploadCloud className="h-4 w-4 text-primary" />{selectedFile ? selectedFile.name : "Choose local result file"}<input type="file" accept=".pdf,.csv,.txt,.json,.xml" className="hidden" onChange={(e) => setSelectedFile(e.target.files?.[0] || null)} /></label>
                <input value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} placeholder="Summary" className="h-10 rounded-lg border border-border bg-background px-3 text-sm md:col-span-2" />
                <textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Notes" className="min-h-[110px] rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                <textarea value={form.interpretation} onChange={(e) => setForm({ ...form, interpretation: e.target.value })} placeholder="Interpretation" className="min-h-[110px] rounded-lg border border-border bg-background px-3 py-2 text-sm" />
              </div>

              <div className="rounded-xl border border-border bg-background p-4">
                <div className="mb-3 flex items-center justify-between"><p className="font-medium text-foreground">Measured values</p><button type="button" onClick={() => setForm({ ...form, findings: [...form.findings, { key: "", value: "" }] })} className="text-sm font-medium text-primary">Add row</button></div>
                <div className="space-y-3">{form.findings.map((finding, index) => <div key={index} className="grid gap-3 md:grid-cols-2"><input value={finding.key} onChange={(e) => { const findings = [...form.findings]; findings[index].key = e.target.value; setForm({ ...form, findings }); }} placeholder="Field" className="h-10 rounded-lg border border-border bg-background px-3 text-sm" /><input value={finding.value} onChange={(e) => { const findings = [...form.findings]; findings[index].value = e.target.value; setForm({ ...form, findings }); }} placeholder="Value" className="h-10 rounded-lg border border-border bg-background px-3 text-sm" /></div>)}</div>
              </div>
            </div>
          </SectionCard>

          <div className="flex flex-col gap-6">
            <SectionCard title="Connected Devices" description="Configured analyzer integrations for this workspace." leadIcon={<Cpu className="h-4 w-4" />}>
              {loadingDevices ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : deviceData.devices.length === 0 ? <p className="text-sm text-muted-foreground">No configured analyzer integrations were found for this tenant.</p> : <div className="space-y-3">{deviceData.devices.map((device) => <div key={device.id || device.name} className="rounded-lg border border-border bg-background p-3"><div className="flex items-center justify-between gap-3"><p className="font-medium text-foreground">{device.name || "Analyzer"}</p><StatusPill tone="info" withDot>{device.status || "connected"}</StatusPill></div><p className="mt-1 text-xs text-muted-foreground">{device.type || "Lab device"}</p></div>)}</div>}
            </SectionCard>
            <SectionCard title="Pending Device Findings" description="Imported analyzer results awaiting attachment." leadIcon={<FileUp className="h-4 w-4" />}>
              {loadingDevices ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : deviceData.pendingResults.length === 0 ? <p className="text-sm text-muted-foreground">No pending device findings to import.</p> : <div className="space-y-3">{deviceData.pendingResults.map((item) => <div key={item.id} className="rounded-lg border border-border bg-background p-3"><p className="font-medium text-foreground">{item.summary || item.deviceName || "Analyzer result"}</p><p className="mt-1 text-xs text-muted-foreground">{item.deviceName || "Device"} {item.labOrderId ? `• linked order ${String(item.labOrderId).slice(-8)}` : ""}</p><button type="button" onClick={() => importDeviceResult(item)} className="mt-3 rounded-lg border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted">Import findings</button></div>)}</div>}
            </SectionCard>
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-3">
          <Link href={path("/lab/lab-results")} className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-muted">Cancel</Link>
          <button onClick={submit} disabled={saving || !form.orderId || !form.summary} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save result</button>
        </div>
      </div>
    </div>
  );
}
