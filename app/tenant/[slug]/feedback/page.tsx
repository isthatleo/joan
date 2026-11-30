"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle,
  Clock,
  Eye,
  Filter,
  Loader2,
  MessageCircle,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Star,
  Trash2,
  UserRound,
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

type FeedbackItem = {
  id: string;
  scope: "tenant" | "platform";
  type: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  createdAt: string;
  updatedAt?: string;
  resolvedAt?: string;
  resolution?: string;
  source?: "employee" | "customer";
  submitterRole?: string;
  user?: { id?: string; fullName?: string; email?: string; tenantId?: string };
  tenant?: { id: string; name: string } | null;
  assignedToUser?: { id: string; fullName?: string; email?: string };
};

type FeedbackStats = {
  total: number;
  service: number;
  platform: number;
  open: number;
  inProgress: number;
  resolved: number;
  customers: number;
  employees: number;
  critical: number;
};

const EMPTY_STATS: FeedbackStats = {
  total: 0,
  service: 0,
  platform: 0,
  open: 0,
  inProgress: 0,
  resolved: 0,
  customers: 0,
  employees: 0,
  critical: 0,
};

const EMPTY_PLATFORM_FORM = {
  type: "bug",
  title: "",
  description: "",
  priority: "medium",
};

const statusOptions = [
  { value: "all", label: "All status" },
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In progress" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
];

const typeOptions = [
  { value: "all", label: "All types" },
  { value: "service", label: "Service delivery" },
  { value: "staff", label: "Staff conduct" },
  { value: "wait_time", label: "Wait time" },
  { value: "billing", label: "Billing" },
  { value: "bug", label: "Bug" },
  { value: "feature_request", label: "Feature request" },
  { value: "feature_improvement", label: "Feature improvement" },
  { value: "general", label: "General" },
];

const platformTypeOptions = [
  { value: "bug", label: "Bug report" },
  { value: "feature_request", label: "Feature request" },
  { value: "feature_improvement", label: "Feature improvement" },
  { value: "improvement", label: "Workflow improvement" },
  { value: "integration_issue", label: "Integration issue" },
  { value: "platform_billing", label: "Platform billing issue" },
  { value: "platform_general", label: "General platform feedback" },
];

function formatDate(value?: string) {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not set" : date.toLocaleString();
}

function priorityClass(priority: string) {
  switch (priority) {
    case "critical":
      return "bg-red-50 text-red-700 border-red-200";
    case "high":
      return "bg-orange-50 text-orange-700 border-orange-200";
    case "medium":
      return "bg-blue-50 text-blue-700 border-blue-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

function typeIcon(type: string) {
  if (type === "bug") return <AlertCircle className="size-4 text-red-600" />;
  if (type.includes("feature")) return <Star className="size-4 text-yellow-600" />;
  return <MessageCircle className="size-4 text-blue-600" />;
}

export default function TenantFeedbackPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [stats, setStats] = useState<FeedbackStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [activeView, setActiveView] = useState<"service" | "platform" | "all">("service");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<FeedbackItem | null>(null);
  const [updateOpen, setUpdateOpen] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [updateForm, setUpdateForm] = useState({ status: "open", assignedTo: "me", resolution: "" });
  const [platformForm, setPlatformForm] = useState(EMPTY_PLATFORM_FORM);

  const fetchFeedback = async (silent = false) => {
    if (!silent) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const query = new URLSearchParams({
        view: activeView,
        status: statusFilter,
        type: typeFilter,
        source: sourceFilter,
      });
      const res = await fetch(`/api/tenant/${slug}/feedback?${query.toString()}`, { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to load feedback");
      setFeedback(Array.isArray(data?.feedback) ? data.feedback : []);
      setStats(data?.stats || EMPTY_STATS);
    } catch (fetchError: any) {
      setError(fetchError?.message || "Failed to load feedback");
      setFeedback([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (slug) fetchFeedback();
  }, [slug, activeView, statusFilter, typeFilter, sourceFilter]);

  const filteredFeedback = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return feedback;
    return feedback.filter((item) =>
      [
        item.title,
        item.description,
        item.type,
        item.priority,
        item.status,
        item.source,
        item.submitterRole,
        item.user?.fullName,
        item.user?.email,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [feedback, search]);

  const openUpdate = (item: FeedbackItem) => {
    setSelected(item);
    setUpdateForm({
      status: item.status || "open",
      assignedTo: item.assignedToUser?.id || "me",
      resolution: item.resolution || "",
    });
    setUpdateOpen(true);
  };

  const updateFeedback = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/tenant/${slug}/feedback`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedbackId: selected.id, ...updateForm }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to update feedback");
      setNotice("Feedback updated.");
      setUpdateOpen(false);
      setSelected(null);
      await fetchFeedback(true);
    } catch (updateError: any) {
      setError(updateError?.message || "Failed to update feedback");
    } finally {
      setSaving(false);
    }
  };

  const submitPlatformFeedback = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/tenant/${slug}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(platformForm),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to submit feedback");
      setNotice("Feedback sent to super admin.");
      setSubmitOpen(false);
      setPlatformForm(EMPTY_PLATFORM_FORM);
      setActiveView("platform");
      await fetchFeedback(true);
    } catch (submitError: any) {
      setError(submitError?.message || "Failed to submit feedback");
    } finally {
      setSaving(false);
    }
  };

  const deleteFeedback = async (item: FeedbackItem) => {
    if (!window.confirm("Delete this feedback entry?")) return;
    setError("");
    setNotice("");
    try {
      const res = await fetch(`/api/tenant/${slug}/feedback?feedbackId=${encodeURIComponent(item.id)}`, { method: "DELETE" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to delete feedback");
      setNotice("Feedback deleted.");
      setSelected(null);
      await fetchFeedback(true);
    } catch (deleteError: any) {
      setError(deleteError?.message || "Failed to delete feedback");
    }
  };

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setTypeFilter("all");
    setSourceFilter("all");
    setActiveView("service");
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Hospital Operations"
        title="Feedback"
        subtitle="Review employee/customer service feedback and send product feedback to super admin."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => fetchFeedback(true)} disabled={refreshing}>
              <RefreshCw className={`size-4 ${refreshing ? "animate-spin" : ""}`} />
              Refresh
            </Button>
            <Button variant="outline" size="sm" onClick={clearFilters}>
              <Filter className="size-4" />
              Clear filters
            </Button>
            <Button size="sm" onClick={() => setSubmitOpen(true)}>
              <Send className="size-4" />
              Send to Super Admin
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
        <StatCard title="Service Feedback" value={stats.service} icon={MessageSquare} tone="info" />
        <StatCard title="Customers" value={stats.customers} icon={Users} tone="success" />
        <StatCard title="Employees" value={stats.employees} icon={UserRound} tone="neutral" />
        <StatCard title="Open" value={stats.open} icon={AlertCircle} tone="warning" />
        <StatCard title="Critical" value={stats.critical} icon={AlertCircle} tone="destructive" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <SectionCard title="Service delivery" description="Tenant operational feedback.">
          <p className="text-sm text-muted-foreground">Patient, guardian, and employee feedback about services, wait times, billing, care, and internal workflows.</p>
        </SectionCard>
        <SectionCard title="Super admin" description="Platform feedback.">
          <p className="text-sm text-muted-foreground">Hospital admin bug reports, feature requests, and product improvement requests are routed to super admin.</p>
        </SectionCard>
        <SectionCard title="Follow up" description="Operational closure.">
          <p className="text-sm text-muted-foreground">Use statuses and resolution notes to keep service feedback accountable and auditable.</p>
        </SectionCard>
      </div>

      <SectionCard title="Feedback filters" description="Search and narrow the feedback queue.">
        <div className="grid gap-3 xl:grid-cols-[1fr_170px_190px_170px]">
          <div className="relative min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search title, submitter, role, service area, or description..."
              className="pl-10"
            />
          </div>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Feedback status" className="h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground">
            {statusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} aria-label="Feedback type" className="h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground">
            {typeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)} disabled={activeView === "platform"} aria-label="Feedback source" className="h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground disabled:opacity-50">
            <option value="all">All sources</option>
            <option value="customer">Customers</option>
            <option value="employee">Employees</option>
          </select>
        </div>
      </SectionCard>

      <SectionCard title="Feedback views" description="Switch between service and platform feedback.">
        <Tabs value={activeView} onValueChange={(value) => setActiveView(value as typeof activeView)}>
          <TabsList variant="line" className="h-auto w-full justify-start overflow-x-auto sm:w-fit">
            {[
              { id: "service", label: "Service Feedback", count: stats.service },
              { id: "platform", label: "Sent to Super Admin", count: stats.platform },
              { id: "all", label: "All", count: stats.total },
            ].map((tab) => (
              <TabsTrigger key={tab.id} value={tab.id} className="gap-2 px-4 py-2">
                {tab.label}
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">{tab.count}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </SectionCard>

      <SectionCard title="Feedback queue" description="Review, update, or remove feedback entries." flush>
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="size-7 animate-spin text-primary" />
          </div>
        ) : filteredFeedback.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <MessageSquare className="mb-4 size-12 opacity-50" />
            <p className="font-semibold">No feedback found</p>
            <p className="text-sm">Adjust filters or submit feedback to super admin.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="border-b border-border bg-muted/40 text-left">
                <tr>
                  <th className="px-4 py-3 font-semibold">Feedback</th>
                  <th className="px-4 py-3 font-semibold">Submitter</th>
                  <th className="px-4 py-3 font-semibold">Scope</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Priority</th>
                  <th className="px-4 py-3 font-semibold">Created</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredFeedback.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/30">
                    <td className="px-4 py-4">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="shrink-0">{typeIcon(item.type)}</div>
                        <div className="min-w-0">
                          <p className="break-words font-semibold">{item.title}</p>
                          <p className="mt-1 line-clamp-1 break-words text-muted-foreground">{item.description}</p>
                          <p className="mt-1 text-xs capitalize text-muted-foreground">{item.type.replaceAll("_", " ")}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <p className="break-words font-medium">{item.user?.fullName || item.user?.email || "Unknown"}</p>
                      <p className="break-words text-xs text-muted-foreground">{item.user?.email || "No email"}</p>
                      <p className="text-xs capitalize text-muted-foreground">{(item.submitterRole || item.source || "unknown").replaceAll("_", " ")}</p>
                    </td>
                    <td className="px-4 py-4">
                      <span className="rounded-full border border-border bg-muted px-2 py-1 text-xs font-semibold capitalize">
                        {item.scope === "platform" ? "Super admin" : item.source || "Tenant"}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <DashboardStatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-4">
                      <span className={`rounded-full border px-2 py-1 text-xs font-semibold capitalize ${priorityClass(item.priority)}`}>{item.priority}</span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-4 text-muted-foreground">{formatDate(item.createdAt)}</td>
                    <td className="px-4 py-4">
                      <div className="flex justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => setSelected(item)}>
                          <Eye className="size-4" />
                          View
                        </Button>
                        {item.scope === "tenant" && (
                          <Button variant="outline" size="sm" onClick={() => openUpdate(item)}>Update</Button>
                        )}
                        <Button variant="outline" size="sm" onClick={() => deleteFeedback(item)}>
                          <Trash2 className="size-4" />
                          Delete
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {submitOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4">
          <Card className="mx-auto max-w-2xl gap-0 py-0">
            <div className="flex items-start justify-between gap-4 border-b border-border p-5">
              <div className="min-w-0">
                <h2 className="text-xl font-semibold">Send Feedback to Super Admin</h2>
                <p className="mt-1 text-sm text-muted-foreground">Use this for bugs, feature improvements, and platform/product requests.</p>
              </div>
              <Button variant="ghost" size="icon" aria-label="Close feedback form" onClick={() => setSubmitOpen(false)}>
                <X className="size-5" />
              </Button>
            </div>
            <form onSubmit={submitPlatformFeedback} className="space-y-4 p-4 sm:p-5">
              <label className="block min-w-0 space-y-2">
                <span className="text-sm font-medium">Feedback type</span>
                <select value={platformForm.type} onChange={(event) => setPlatformForm({ ...platformForm, type: event.target.value })} className="h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground">
                  {platformTypeOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
              <label className="block min-w-0 space-y-2">
                <span className="text-sm font-medium">Title</span>
                <Input required value={platformForm.title} onChange={(event) => setPlatformForm({ ...platformForm, title: event.target.value })} placeholder="Short, clear summary" />
              </label>
              <label className="block min-w-0 space-y-2">
                <span className="text-sm font-medium">Description</span>
                <Textarea required rows={6} value={platformForm.description} onChange={(event) => setPlatformForm({ ...platformForm, description: event.target.value })} placeholder="Include page, workflow, expected result, actual result, urgency, and any screenshots/reference if relevant." />
              </label>
              <label className="block min-w-0 space-y-2">
                <span className="text-sm font-medium">Priority</span>
                <select value={platformForm.priority} onChange={(event) => setPlatformForm({ ...platformForm, priority: event.target.value })} className="h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground">
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </label>
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setSubmitOpen(false)}>Cancel</Button>
                <Button type="submit" disabled={saving}>
                  {saving ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  Send Feedback
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {(selected || updateOpen) && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 p-4">
          <Card className="mx-auto max-w-2xl gap-0 py-0">
            <div className="flex items-start justify-between gap-4 border-b border-border p-5">
              <div className="min-w-0">
                <h2 className="break-words text-xl font-semibold">{updateOpen ? "Update Feedback" : selected?.title}</h2>
                <p className="mt-1 break-words text-sm text-muted-foreground">{selected?.user?.fullName || selected?.user?.email || "Unknown submitter"} • {formatDate(selected?.createdAt)}</p>
              </div>
              <Button variant="ghost" size="icon" aria-label="Close feedback details" onClick={() => { setSelected(null); setUpdateOpen(false); }}>
                <X className="size-5" />
              </Button>
            </div>
            {selected && !updateOpen && (
              <div className="space-y-5 p-4 sm:p-5">
                <p className="whitespace-pre-wrap break-words text-sm leading-6">{selected.description}</p>
                <DashboardDefinitionList
                  items={[
                    { label: "Scope", value: <span className="capitalize">{selected.scope}</span> },
                    { label: "Source", value: <span className="capitalize">{selected.source || "platform"}</span> },
                    { label: "Status", value: <DashboardStatusBadge status={selected.status} /> },
                    { label: "Priority", value: <span className="capitalize">{selected.priority}</span> },
                  ]}
                />
                {selected.resolution && (
                  <SectionCard title="Resolution" className="border-emerald-200 bg-emerald-50">
                    <p className="whitespace-pre-wrap break-words text-sm text-emerald-900">{selected.resolution}</p>
                  </SectionCard>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  {selected.scope === "tenant" && (
                    <Button variant="outline" onClick={() => openUpdate(selected)}>Update Status</Button>
                  )}
                  <Button variant="outline" onClick={() => deleteFeedback(selected)}>
                    <Trash2 className="size-4" />
                    Delete
                  </Button>
                </div>
              </div>
            )}
            {selected && updateOpen && (
              <form onSubmit={updateFeedback} className="space-y-4 p-4 sm:p-5">
                <SectionCard title="Selected feedback">
                  <p className="break-words font-semibold">{selected.title}</p>
                  <p className="mt-1 line-clamp-3 break-words text-sm text-muted-foreground">{selected.description}</p>
                </SectionCard>
                <label className="block min-w-0 space-y-2">
                  <span className="text-sm font-medium">Status</span>
                  <select value={updateForm.status} onChange={(event) => setUpdateForm({ ...updateForm, status: event.target.value })} className="h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground">
                    <option value="open">Open</option>
                    <option value="in_progress">In progress</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                </label>
                <label className="block min-w-0 space-y-2">
                  <span className="text-sm font-medium">Assign</span>
                  <select value={updateForm.assignedTo} onChange={(event) => setUpdateForm({ ...updateForm, assignedTo: event.target.value })} className="h-10 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm text-foreground">
                    <option value="">Unassigned</option>
                    <option value="me">Assign to me</option>
                  </select>
                </label>
                <label className="block min-w-0 space-y-2">
                  <span className="text-sm font-medium">Resolution / internal notes</span>
                  <Textarea rows={5} value={updateForm.resolution} onChange={(event) => setUpdateForm({ ...updateForm, resolution: event.target.value })} placeholder="Document follow-up, actions taken, or closure notes." />
                </label>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setUpdateOpen(false)}>Cancel</Button>
                  <Button type="submit" disabled={saving}>
                    {saving ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle className="size-4" />}
                    Save Update
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
