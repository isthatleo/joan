"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { BellRing, CalendarClock, CircleAlert, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

type AlertItem = {
  id: string;
  childName: string;
  type: string;
  title: string;
  message: string;
  severity: string;
  status: string;
  createdAt?: string | null;
  dueDate?: string | null;
  actionRequired: boolean;
  actionUrl?: string | null;
};

type Settings = {
  emailNotifications: boolean;
  smsNotifications: boolean;
  pushNotifications: boolean;
  appointmentReminders: boolean;
  vaccinationReminders: boolean;
  medicationReminders: boolean;
  healthCheckReminders: boolean;
  reminderAdvanceTime: number;
};

type Payload = { alerts: AlertItem[]; settings: Settings };

const SEVERITY_TONES: Record<string, "success" | "warning" | "info" | "destructive" | "neutral"> = {
  low: "info",
  medium: "warning",
  high: "destructive",
  critical: "destructive",
};

const STATUS_TONES: Record<string, "success" | "warning" | "info" | "destructive" | "neutral"> = {
  active: "warning",
  acknowledged: "info",
  resolved: "success",
};

export default function GuardianAlertsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [data, setData] = useState<Payload | null>(null);
  const [status, setStatus] = useState("all");
  const [severity, setSeverity] = useState("all");
  const [childName, setChildName] = useState("all");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  async function load(showSpinner = true) {
    if (showSpinner) setRefreshing(true);
    const response = await fetch(`/api/tenant/${slug}/guardian/alerts`, { cache: "no-store", credentials: "include" });
    if (response.ok) setData(await response.json());
    setRefreshing(false);
  }

  useEffect(() => {
    load();
    const interval = setInterval(() => load(false), 30000);
    return () => clearInterval(interval);
  }, [slug]);

  async function updateSettings(next: Settings, key?: string) {
    setSavingKey(key || "settings");
    const response = await fetch(`/api/tenant/${slug}/guardian/alerts/settings`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(next),
    });
    if (response.ok) setData((current) => (current ? { ...current, settings: next } : current));
    setSavingKey(null);
  }

  async function acknowledge(id: string) {
    setSavingKey(id);
    await fetch(`/api/tenant/${slug}/guardian/alerts/${id}/acknowledge`, { method: "POST", credentials: "include" });
    await load(false);
    setSavingKey(null);
  }

  const childOptions = useMemo(
    () => ["all", ...Array.from(new Set((data?.alerts || []).map((item) => item.childName).filter(Boolean)))],
    [data?.alerts],
  );

  const alerts = useMemo(
    () =>
      (data?.alerts || []).filter((item) => {
        const matchesStatus = status === "all" || item.status === status;
        const matchesSeverity = severity === "all" || item.severity === severity;
        const matchesChild = childName === "all" || item.childName === childName;
        const matchesSearch = [item.title, item.message, item.childName, item.type]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(search.toLowerCase()));
        return matchesStatus && matchesSeverity && matchesChild && matchesSearch;
      }),
    [childName, data?.alerts, search, severity, status],
  );

  const summary = useMemo(() => {
    const all = data?.alerts || [];
    const dueToday = all.filter((item) => item.dueDate && new Date(item.dueDate).toDateString() === new Date().toDateString()).length;
    return {
      total: all.length,
      active: all.filter((item) => item.status === "active").length,
      highSeverity: all.filter((item) => ["high", "critical"].includes(item.severity)).length,
      dueToday,
      acknowledged: all.filter((item) => item.status === "acknowledged").length,
      actionRequired: all.filter((item) => item.actionRequired).length,
    };
  }, [data?.alerts]);

  if (!data) return <div className="flex min-h-64 items-center justify-center rounded-2xl border border-border bg-card text-sm text-muted-foreground">Loading alerts...</div>;

  const selectClass = "w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Alerts & Reminders"
        title="Family alerts and reminder controls"
        subtitle="Appointments, balances, system notices, and reminder preferences for linked profiles."
        actions={
          <button onClick={() => load()} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:opacity-90">
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-6">
        <StatCard title="Total alerts" value={summary.total} icon={BellRing} tone="primary" />
        <StatCard title="Active" value={summary.active} icon={CircleAlert} tone="warning" />
        <StatCard title="Acknowledged" value={summary.acknowledged} icon={ShieldCheck} tone="success" />
        <StatCard title="High severity" value={summary.highSeverity} icon={CircleAlert} tone="destructive" />
        <StatCard title="Due today" value={summary.dueToday} icon={CalendarClock} tone="info" />
        <StatCard title="Action required" value={summary.actionRequired} icon={BellRing} tone="warning" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[0.92fr_1.08fr]">
        <div className="flex flex-col gap-6">
          <SectionCard title="Reminder settings" description="Choose which notices are delivered" leadIcon={<BellRing className="h-4 w-4" />}>
            <div className="grid gap-3">
              {Object.entries(data.settings).map(([key, value]) =>
                typeof value === "boolean" ? (
                  <label key={key} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground">
                    <span>{key.replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase())}</span>
                    <input
                      type="checkbox"
                      checked={value}
                      onChange={(e) => updateSettings({ ...data.settings, [key]: e.target.checked } as Settings, key)}
                    />
                  </label>
                ) : (
                  <div key={key} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground">
                    <span>Reminder advance time (minutes)</span>
                    <input
                      type="number"
                      min={5}
                      step={5}
                      value={value}
                      onChange={(e) => updateSettings({ ...data.settings, reminderAdvanceTime: Number(e.target.value) } as Settings, key)}
                      className="w-28 rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground"
                    />
                  </div>
                ),
              )}
            </div>
            {savingKey === "settings" ? <p className="mt-3 text-sm text-muted-foreground">Saving reminder settings...</p> : null}
          </SectionCard>

          <SectionCard title="Reminder guidance" description="How each notice is used" leadIcon={<ShieldCheck className="h-4 w-4" />}>
            <div className="space-y-3 text-sm text-muted-foreground">
              <p>Appointment reminders track scheduled visits and surface when action is required.</p>
              <p>Billing alerts appear when a family balance can block downstream access like lab result downloads.</p>
              <p>Use acknowledgement to clear reviewed items without losing the audit trail of recent family alerts.</p>
            </div>
          </SectionCard>
        </div>

        <div className="flex flex-col gap-6">
          <SectionCard title="Filters" description="Narrow the alert feed" contentClassName="p-4">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              <div className="relative xl:col-span-2">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search alerts" className="w-full rounded-xl border border-border bg-background py-2 pl-10 pr-3 text-sm text-foreground" />
              </div>
              <select value={childName} onChange={(e) => setChildName(e.target.value)} className={selectClass}>
                {childOptions.map((item) => <option key={item} value={item}>{item === "all" ? "All children" : item}</option>)}
              </select>
              <select value={severity} onChange={(e) => setSeverity(e.target.value)} className={selectClass}>
                <option value="all">All severity</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
                <option value="critical">Critical</option>
              </select>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${selectClass} xl:col-span-2`}>
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="acknowledged">Acknowledged</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>
          </SectionCard>

          <SectionCard title="Alert feed" description={`${alerts.length} item${alerts.length === 1 ? "" : "s"} in this view`} leadIcon={<BellRing className="h-4 w-4" />}>
            <div className="space-y-3">
              {alerts.length ? alerts.map((item) => (
                <div key={item.id} className="rounded-xl border border-border bg-background p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-medium text-foreground">{item.title}</p>
                      <p className="text-sm text-muted-foreground">{item.childName || "Family"} - {item.message}</p>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                        <span>{item.createdAt ? new Date(item.createdAt).toLocaleString() : "-"}</span>
                        {item.dueDate ? <span>Due {new Date(item.dueDate).toLocaleString()}</span> : null}
                        <span className="capitalize">{item.type}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <StatusPill tone={SEVERITY_TONES[item.severity] || "neutral"} withDot className="capitalize">{item.severity}</StatusPill>
                      <StatusPill tone={STATUS_TONES[item.status] || "neutral"} className="capitalize">{item.status}</StatusPill>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {item.actionUrl ? <Link href={item.actionUrl} className="rounded-lg border border-border px-3 py-2 text-sm text-foreground transition hover:bg-muted">Open</Link> : null}
                    {item.status === "active" ? (
                      <button onClick={() => acknowledge(item.id)} disabled={savingKey === item.id} className="rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
                        {savingKey === item.id ? "Saving..." : "Acknowledge"}
                      </button>
                    ) : null}
                  </div>
                </div>
              )) : <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No alerts matched the current filters.</p>}
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
