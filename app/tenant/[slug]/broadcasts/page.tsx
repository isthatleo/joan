"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle,
  Clock,
  Eye,
  FileText,
  Filter,
  Image as ImageIcon,
  Info,
  Loader2,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Target,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/PageHeader";
import { SectionCard } from "@/components/SectionCard";
import { StatCard } from "@/components/StatCard";
import { DashboardDefinitionList, DashboardStatusBadge } from "@/components/zyraos-dashboard";

type BroadcastStatus = "draft" | "scheduled" | "sent" | "cancelled";
type BroadcastType = "announcement" | "memo" | "alert" | "reminder" | "update" | "flyer" | "poster";

type Broadcast = {
  id: string;
  title: string;
  message: string;
  type: BroadcastType;
  priority: "low" | "normal" | "high" | "urgent";
  targetAudience: string[];
  status: BroadcastStatus;
  scheduledFor?: string;
  sentAt?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  attachmentType?: string;
  recipientCount: number;
  readCount: number;
  createdBy: { id: string; name: string; role: string };
  createdAt: string;
  updatedAt?: string;
};

type Stats = {
  total: number;
  sent: number;
  scheduled: number;
  drafts: number;
  totalReach: number;
  readRate: number;
};

type BroadcastForm = {
  title: string;
  message: string;
  type: BroadcastType;
  priority: "low" | "normal" | "high" | "urgent";
  targetAudience: string[];
  status: BroadcastStatus;
  scheduledFor: string;
  attachmentUrl: string;
  attachmentName: string;
  attachmentType: string;
};

const EMPTY_FORM: BroadcastForm = {
  title: "",
  message: "",
  type: "announcement",
  priority: "normal",
  targetAudience: ["all_staff"],
  status: "draft",
  scheduledFor: "",
  attachmentUrl: "",
  attachmentName: "",
  attachmentType: "",
};

const EMPTY_STATS: Stats = { total: 0, sent: 0, scheduled: 0, drafts: 0, totalReach: 0, readRate: 0 };

const tabs = [
  { id: "all", label: "All Broadcasts", icon: Megaphone },
  { id: "draft", label: "Drafts", icon: Clock },
  { id: "scheduled", label: "Scheduled", icon: Calendar },
  { id: "sent", label: "Sent", icon: CheckCircle },
  { id: "cancelled", label: "Cancelled", icon: AlertTriangle },
];

const typeOptions: Array<{ value: BroadcastType | "all"; label: string }> = [
  { value: "all", label: "All types" },
  { value: "announcement", label: "Announcement" },
  { value: "memo", label: "Memo" },
  { value: "alert", label: "Alert" },
  { value: "reminder", label: "Reminder" },
  { value: "update", label: "Update" },
  { value: "flyer", label: "Flyer" },
  { value: "poster", label: "Poster" },
];

const audienceOptions = [
  { value: "all_staff", label: "All staff" },
  { value: "clinical", label: "Clinical teams" },
  { value: "administration", label: "Administration" },
  { value: "doctors", label: "Doctors" },
  { value: "nurses", label: "Nurses" },
  { value: "lab", label: "Lab team" },
  { value: "pharmacy", label: "Pharmacy" },
  { value: "accountants", label: "Accountants" },
  { value: "reception", label: "Reception" },
  { value: "patients", label: "Patients" },
  { value: "guardians", label: "Guardians" },
  { value: "all_users", label: "Everyone in tenant" },
];

function formatDate(value?: string) {
  if (!value) return "Not set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Not set";
  return date.toLocaleString();
}

function getTypeIcon(type: string) {
  switch (type) {
    case "alert":
      return <AlertTriangle className="size-4 text-red-600" />;
    case "memo":
      return <FileText className="size-4 text-slate-700" />;
    case "flyer":
    case "poster":
      return <ImageIcon className="size-4 text-pink-600" />;
    case "reminder":
      return <Bell className="size-4 text-orange-600" />;
    case "update":
      return <Info className="size-4 text-green-600" />;
    default:
      return <Megaphone className="size-4 text-blue-600" />;
  }
}

function priorityClass(priority: string) {
  switch (priority) {
    case "urgent":
      return "text-red-700 bg-red-50 border-red-200";
    case "high":
      return "text-orange-700 bg-orange-50 border-orange-200";
    case "normal":
      return "text-blue-700 bg-blue-50 border-blue-200";
    default:
      return "text-gray-700 bg-gray-50 border-gray-200";
  }
}

export default function BroadcastsPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [stats, setStats] = useState<Stats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [activeTab, setActiveTab] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<Broadcast | null>(null);
  const [form, setForm] = useState<BroadcastForm>(EMPTY_FORM);

  const fetchBroadcasts = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const query = new URLSearchParams({ status: activeTab, type: typeFilter });
      const res = await fetch(`/api/tenant/${slug}/broadcasts?${query.toString()}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to fetch broadcasts");
      setBroadcasts(Array.isArray(data?.broadcasts) ? data.broadcasts : []);
      setStats(data?.stats || EMPTY_STATS);
    } catch (fetchError: any) {
      setError(fetchError?.message || "Failed to fetch broadcasts");
      setBroadcasts([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (slug) fetchBroadcasts();
  }, [slug, activeTab, typeFilter]);

  const filteredBroadcasts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return broadcasts;
    return broadcasts.filter((broadcast) =>
      [broadcast.title, broadcast.message, broadcast.type, broadcast.priority, broadcast.status, ...(broadcast.targetAudience || [])]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [broadcasts, search]);

  const setAudience = (value: string) => {
    setForm((current) => {
      const next = current.targetAudience.includes(value)
        ? current.targetAudience.filter((item) => item !== value)
        : [...current.targetAudience, value];
      return { ...current, targetAudience: next.length ? next : ["all_staff"] };
    });
  };

  const uploadAsset = async (file: File) => {
    setUploading(true);
    setError("");
    try {
      const uploadData = new FormData();
      uploadData.append("file", file);
      const res = await fetch(`/api/tenant/${slug}/broadcasts/upload`, { method: "POST", body: uploadData });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to upload asset");
      setForm((current) => ({
        ...current,
        attachmentUrl: data.url,
        attachmentName: data.filename,
        attachmentType: data.fileType,
      }));
      setNotice("Attachment uploaded.");
    } catch (uploadError: any) {
      setError(uploadError?.message || "Failed to upload attachment");
    } finally {
      setUploading(false);
    }
  };

  const submitBroadcast = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/tenant/${slug}/broadcasts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to create broadcast");
      setCreateOpen(false);
      setForm(EMPTY_FORM);
      setNotice(form.status === "sent" ? `Broadcast sent to ${data.recipientCount || 0} recipients.` : "Broadcast saved.");
      await fetchBroadcasts(true);
    } catch (submitError: any) {
      setError(submitError?.message || "Failed to create broadcast");
    } finally {
      setSaving(false);
    }
  };

  const runAction = async (broadcast: Broadcast, action: "send" | "cancel" | "delete") => {
    const labels = { send: "send this broadcast", cancel: "cancel this scheduled broadcast", delete: "delete this broadcast" };
    if (!window.confirm(`Are you sure you want to ${labels[action]}?`)) return;
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/tenant/${slug}/broadcasts`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ broadcastId: broadcast.id, action }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Action failed");
      setNotice(action === "send" ? `Broadcast sent to ${data.recipientCount || 0} recipients.` : "Broadcast updated.");
      setSelected(null);
      await fetchBroadcasts(true);
    } catch (actionError: any) {
      setError(actionError?.message || "Action failed");
    }
  };

  const clearFilters = () => {
    setSearch("");
    setTypeFilter("all");
    setActiveTab("all");
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Communication"
        title="Broadcasts"
        subtitle="Publish announcements, memos, alerts, posters, and flyers to tenant audiences."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => fetchBroadcasts(true)} disabled={refreshing}>
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={clearFilters}>
              <Filter className="size-4" />
              Clear Filters
            </Button>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" />
              New Broadcast
            </Button>
          </>
        }
      />

      {(error || notice) && (
        <SectionCard className={error ? "border-red-200 bg-red-50 text-sm text-red-700" : "border-emerald-200 bg-emerald-50 text-sm text-emerald-700"}>
          {error || notice}
        </SectionCard>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard title="Total" value={stats.total} icon={Megaphone} tone="info" />
        <StatCard title="Sent" value={stats.sent} icon={CheckCircle} tone="success" />
        <StatCard title="Scheduled" value={stats.scheduled} icon={Calendar} tone="warning" />
        <StatCard title="Reach" value={stats.totalReach.toLocaleString()} icon={Users} tone="neutral" />
        <StatCard title="Read Rate" value={`${stats.readRate}%`} icon={Eye} tone="primary" />
      </div>

      <SectionCard title="Broadcast filters" description="Search the library or narrow it by broadcast type.">
        <div className="grid gap-3 lg:grid-cols-[1fr_220px]">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search by title, message, audience, priority, or status..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-10"
            />
          </div>
          <select
            aria-label="Broadcast type"
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            className="h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
          >
            {typeOptions.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
        </div>
      </SectionCard>

      <SectionCard title="Broadcast views" description="Filter the library by publication state.">
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList variant="line" className="h-auto w-full justify-start overflow-x-auto sm:w-fit">
            {tabs.map((tab) => (
              <TabsTrigger key={tab.id} value={tab.id} className="gap-2 px-4 py-2">
                <tab.icon className="size-4" />
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </SectionCard>

      {loading ? (
        <SectionCard title="Broadcasts" description="Loading broadcast library...">
          <div className="flex items-center justify-center py-12">
            <Loader2 className="size-7 animate-spin text-primary" />
          </div>
        </SectionCard>
      ) : filteredBroadcasts.length === 0 ? (
        <SectionCard title="No broadcasts found" description="Create a broadcast or adjust your filters.">
          <div className="py-10 text-center text-muted-foreground">
            <Megaphone className="mx-auto mb-4 size-12 opacity-50" />
            <p className="font-semibold">No broadcasts found</p>
            <p className="text-sm">Create a broadcast or adjust your filters.</p>
          </div>
        </SectionCard>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
          {filteredBroadcasts.map((broadcast) => {
            const readRate = broadcast.recipientCount ? Math.round((broadcast.readCount / broadcast.recipientCount) * 100) : 0;
            return (
              <SectionCard
                key={broadcast.id}
                title={broadcast.title}
                description={`${broadcast.type.replace("_", " ")} · ${formatDate(broadcast.status === "scheduled" ? broadcast.scheduledFor : broadcast.sentAt || broadcast.createdAt)}`}
                actions={<DashboardStatusBadge status={broadcast.status} />}
              >
                <div className="space-y-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="shrink-0">{getTypeIcon(broadcast.type)}</div>
                    <p className="line-clamp-3 min-w-0 text-sm text-muted-foreground">{broadcast.message}</p>
                  </div>

                  {broadcast.attachmentUrl && (
                    <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
                      <a href={broadcast.attachmentUrl} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-2 font-medium hover:underline">
                        {broadcast.attachmentType?.startsWith("image") ? <ImageIcon className="size-4" /> : <FileText className="size-4" />}
                        <span className="break-all">{broadcast.attachmentName || "View attachment"}</span>
                      </a>
                    </div>
                  )}

                  <DashboardDefinitionList
                    items={[
                      { label: "Priority", value: <span className={`rounded-md border px-2 py-1 text-xs font-medium capitalize ${priorityClass(broadcast.priority)}`}>{broadcast.priority}</span> },
                      { label: "Recipients", value: broadcast.recipientCount.toLocaleString(), mono: true },
                      { label: "Read Rate", value: `${readRate}%`, mono: true },
                      { label: broadcast.status === "scheduled" ? "Scheduled" : "Sent/Created", value: formatDate(broadcast.status === "scheduled" ? broadcast.scheduledFor : broadcast.sentAt || broadcast.createdAt), mono: true },
                    ]}
                  />

                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" className="flex-1" onClick={() => setSelected(broadcast)}>
                      <Eye className="size-4" />
                      View
                    </Button>
                    {(broadcast.status === "draft" || broadcast.status === "scheduled") && (
                      <Button size="sm" className="flex-1" onClick={() => runAction(broadcast, "send")}>
                        <Send className="size-4" />
                        Send
                      </Button>
                    )}
                    {broadcast.status === "scheduled" && (
                      <Button variant="outline" size="sm" onClick={() => runAction(broadcast, "cancel")}>
                        Cancel
                      </Button>
                    )}
                  </div>
                </div>
              </SectionCard>
            );
          })}
        </div>
      )}

      {createOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4">
          <Card className="mx-auto max-w-3xl gap-0 py-0">
            <div className="flex flex-col gap-3 border-b border-border p-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-xl font-semibold">Create Broadcast</h2>
                <p className="mt-1 text-sm text-muted-foreground">Send now, schedule, or save as draft.</p>
              </div>
              <Button variant="ghost" size="icon" aria-label="Close create broadcast" onClick={() => setCreateOpen(false)}>
                <X className="size-5" />
              </Button>
            </div>

            <form onSubmit={submitBroadcast} className="space-y-5 p-4 sm:p-5">
              <div className="grid gap-4 lg:grid-cols-3">
                <label className="min-w-0 space-y-2 lg:col-span-2">
                  <span className="text-sm font-medium">Title</span>
                  <Input required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
                </label>
                <label className="min-w-0 space-y-2">
                  <span className="text-sm font-medium">Type</span>
                  <select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as BroadcastType })} className="h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground">
                    {typeOptions.filter((item) => item.value !== "all").map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block min-w-0 space-y-2">
                <span className="text-sm font-medium">Message</span>
                <Textarea required rows={6} value={form.message} onChange={(event) => setForm({ ...form, message: event.target.value })} className="resize-y" />
              </label>

              <div className="grid gap-4 lg:grid-cols-3">
                <label className="min-w-0 space-y-2">
                  <span className="text-sm font-medium">Priority</span>
                  <select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value as BroadcastForm["priority"] })} className="h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground">
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </label>
                <label className="min-w-0 space-y-2">
                  <span className="text-sm font-medium">Publish mode</span>
                  <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as BroadcastStatus })} className="h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground">
                    <option value="draft">Save draft</option>
                    <option value="sent">Send now</option>
                    <option value="scheduled">Schedule</option>
                  </select>
                </label>
                <label className="min-w-0 space-y-2">
                  <span className="text-sm font-medium">Scheduled for</span>
                  <Input type="datetime-local" disabled={form.status !== "scheduled"} required={form.status === "scheduled"} value={form.scheduledFor} onChange={(event) => setForm({ ...form, scheduledFor: event.target.value })} className="h-10" />
                </label>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Target className="size-4" />
                  Target Audience
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {audienceOptions.map((audience) => (
                    <label key={audience.value} className="flex min-w-0 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                      <input type="checkbox" checked={form.targetAudience.includes(audience.value)} onChange={() => setAudience(audience.value)} />
                      {audience.label}
                    </label>
                  ))}
                </div>
              </div>

              <SectionCard title="Attachment" description="Supports JPG, PNG, WebP, and PDF. Images are compressed for faster loading.">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="min-w-0 text-sm font-medium">Flyer, poster, or PDF memo</p>
                  {uploading && <Loader2 className="size-5 animate-spin text-primary" />}
                </div>
                <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-muted">
                  <Upload className="size-4" />
                  Upload asset
                  <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(event) => event.target.files?.[0] && uploadAsset(event.target.files[0])} />
                </label>
                {form.attachmentUrl && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/40 p-3 text-sm">
                    <a href={form.attachmentUrl} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-2 font-medium hover:underline">
                      {form.attachmentType.startsWith("image") ? <ImageIcon className="size-4" /> : <FileText className="size-4" />}
                      <span className="break-all">{form.attachmentName}</span>
                    </a>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setForm({ ...form, attachmentUrl: "", attachmentName: "", attachmentType: "" })}>Remove</Button>
                  </div>
                )}
              </SectionCard>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={saving || uploading}>
                  {saving ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  {form.status === "sent" ? "Send Broadcast" : form.status === "scheduled" ? "Schedule Broadcast" : "Save Draft"}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4">
          <Card className="mx-auto max-w-2xl gap-0 py-0">
            <div className="flex items-start justify-between gap-4 border-b border-border p-5">
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <div className="shrink-0">{getTypeIcon(selected.type)}</div>
                  <DashboardStatusBadge status={selected.status} />
                </div>
                <h2 className="break-words text-xl font-semibold">{selected.title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">Created by {selected.createdBy?.name || "Hospital Admin"} on {formatDate(selected.createdAt)}</p>
              </div>
              <Button variant="ghost" size="icon" aria-label="Close broadcast details" onClick={() => setSelected(null)}>
                <X className="size-5" />
              </Button>
            </div>
            <div className="space-y-5 p-4 sm:p-5">
              <p className="whitespace-pre-wrap break-words text-sm leading-6">{selected.message}</p>
              {selected.attachmentUrl && (
                <SectionCard title="Attachment">
                  {selected.attachmentType?.startsWith("image") ? (
                    <a href={selected.attachmentUrl} target="_blank" rel="noreferrer">
                      <img src={selected.attachmentUrl} alt={selected.attachmentName || selected.title} className="max-h-80 w-full rounded-lg bg-muted object-contain" />
                    </a>
                  ) : (
                    <a href={selected.attachmentUrl} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-2 text-sm font-medium hover:underline">
                      <FileText className="size-4" />
                      <span className="break-all">{selected.attachmentName || "Open PDF"}</span>
                    </a>
                  )}
                </SectionCard>
              )}
              <DashboardDefinitionList
                items={[
                  { label: "Recipients", value: selected.recipientCount, mono: true },
                  { label: "Reads", value: selected.readCount, mono: true },
                  { label: "Priority", value: <span className="capitalize">{selected.priority}</span> },
                  { label: "Type", value: <span className="capitalize">{selected.type.replace("_", " ")}</span> },
                ]}
              />
              <DashboardDefinitionList
                items={[
                  { label: "Audience", value: (selected.targetAudience || []).join(", ") || "Not set" },
                  { label: "Scheduled", value: formatDate(selected.scheduledFor), mono: true },
                  { label: "Sent", value: formatDate(selected.sentAt), mono: true },
                ]}
              />
              <div className="flex flex-wrap justify-end gap-2">
                {(selected.status === "draft" || selected.status === "scheduled") && (
                  <Button size="sm" onClick={() => runAction(selected, "send")}>
                    <Send className="size-4" />
                    Send Now
                  </Button>
                )}
                {selected.status === "scheduled" && (
                  <Button variant="outline" size="sm" onClick={() => runAction(selected, "cancel")}>Cancel Schedule</Button>
                )}
                <Button variant="outline" size="sm" onClick={() => runAction(selected, "delete")}>
                  <Trash2 className="size-4" />
                  Delete
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
