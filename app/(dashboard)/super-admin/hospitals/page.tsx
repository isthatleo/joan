"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  Search,
  Plus,
  Edit,
  MoreVertical,
  CheckCircle,
  XCircle,
  Users,
  DollarSign,
  ChevronRight,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DashboardKpiCard, DashboardDistributionList, DashboardEmptyState, DashboardStatusBadge, DashboardMasthead } from "@/components/zyraos-dashboard";
import type { DashboardDistributionItem } from "@/components/zyraos-dashboard";
import { cn } from "@/lib/utils";

type Tenant = {
  id: string;
  name: string;
  slug: string;
  plan: string;
  isActive: boolean;
  contactEmail?: string;
  createdAt?: string;
  patientCount?: number;
  staffCount?: number;
  revenue?: number;
};
type Stats = { total: number; active: number; inactive: number };

export default function SuperAdminHospitals() {
  const [search, setSearch] = useState("");
  const [planFilter, setPlanFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [lifecycleDistribution, setLifecycleDistribution] = useState<DashboardDistributionItem[]>([]);

  useEffect(() => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (planFilter) params.set("plan", planFilter);
    if (statusFilter) params.set("status", statusFilter);
    setIsLoading(true);
    fetch(`/api/tenants?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => setTenants(Array.isArray(d) ? d : []))
      .catch(() => setTenants([]))
      .finally(() => setIsLoading(false));
  }, [search, planFilter, statusFilter]);

  useEffect(() => {
    fetch("/api/tenants?stats=true").then((r) => r.json()).then(setStats).catch(() => {});
  }, []);

  useEffect(() => {
    fetch("/api/tenants?lifecycle=true").then((r) => r.json()).then(setLifecycleDistribution).catch(() => {});
  }, []);

  const list = tenants;
  const total = stats?.total ?? list.length;
  const active = stats?.active ?? list.filter((t) => t.isActive).length;
  const inactive = stats?.inactive ?? list.filter((t) => !t.isActive).length;
  const premium = list.filter((t) => t.plan === "Premium").length;

  const money = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
  const compact = new Intl.NumberFormat(undefined, {
    notation: "compact",
    maximumFractionDigits: 1,
  });

  return (
    <div className="min-h-screen bg-background">
      {/* Background glow */}
      <div className="fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,var(--primary)/0.08,transparent_60%)] dark:bg-[radial-gradient(ellipse_at_top,var(--primary)/0.05,transparent_60%)]" />
      <div className="fixed inset-0 -z-10 opacity-10 [background-image:linear-gradient(to_right,rgba(255,255,255,.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,.06)_1px,transparent_1px)] [background-size:48px_48px]" />

      <div className="space-y-8 lg:space-y-10 p-4 lg:p-6">
        {/* Page Header - Zyraos Masthead */}
        <DashboardMasthead
          eyebrow="PLATFORM / HOSPITALS"
          title="Hospital Management"
          description="Manage all registered hospitals in the network"
          actions={
            <Link href="/super-admin/hospitals/provision">
              <Button>
                <Plus className="h-4 w-4 mr-1.5" />
                Provision Hospital
              </Button>
            </Link>
          }
          meta={[
            { label: "Total", value: total },
            { label: "Active", value: active },
            { label: "Inactive", value: inactive },
          ]}
        />

        {/* KPIs - Zyraos style */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <DashboardKpiCard
            title="Total Hospitals"
            value={total}
            description="Across the platform"
            icon={Building2}
            trend={undefined}
          />
          <DashboardKpiCard
            title="Active"
            value={active}
            description="Currently operational"
            icon={CheckCircle}
            trend={undefined}
          />
          <DashboardKpiCard
            title="Inactive"
            value={inactive}
            description="Suspended or paused"
            icon={XCircle}
            trend={undefined}
          />
          <DashboardKpiCard
            title="Premium Tier"
            value={premium}
            description="High-revenue accounts"
            icon={DollarSign}
            trend={undefined}
          />
        </div>

        {/* Lifecycle Distribution */}
        {lifecycleDistribution.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-medium">Lifecycle Distribution</CardTitle>
            </CardHeader>
            <CardContent>
              <DashboardDistributionList items={lifecycleDistribution} />
            </CardContent>
          </Card>
        )}

        {/* Search & Filter */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-medium">Search & Filter</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-3 md:flex-row md:items-center">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search hospitals by name, slug, or email..."
                  className="pl-10"
                />
              </div>
              <Select value={planFilter} onValueChange={setPlanFilter}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="All Plans" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Plans</SelectItem>
                  <SelectItem value="Premium">Premium</SelectItem>
                  <SelectItem value="Standard">Standard</SelectItem>
                  <SelectItem value="Basic">Basic</SelectItem>
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[160px]">
                  <SelectValue placeholder="All Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">All Status</SelectItem>
                  <SelectItem value="true">Active</SelectItem>
                  <SelectItem value="false">Inactive</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Hospitals Table - Zyraos style */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base font-medium">All Hospitals</CardTitle>
              <span className="text-sm text-muted-foreground">{list.length} result{list.length === 1 ? "" : "s"}</span>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="p-8 text-center text-sm text-muted-foreground">Loading hospitals…</div>
            ) : list.length === 0 ? (
              <DashboardEmptyState
                label="No hospitals yet. Provision your first hospital to start onboarding tenants."
                className="p-12"
              />
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[35%]">Hospital</TableHead>
                      <TableHead>Plan</TableHead>
                      <TableHead className="hidden md:table-cell">Contact</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="hidden lg:table-cell">Patients</TableHead>
                      <TableHead className="hidden lg:table-cell">Staff</TableHead>
                      <TableHead className="hidden xl:table-cell text-right">Revenue</TableHead>
                      <TableHead className="text-right w-[100px]">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {list.map((h: any) => (
                      <TableRow key={h.id} className="hover:bg-muted/50 transition-colors">
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                              <Building2 className="h-5 w-5" />
                            </div>
                            <div>
                              <p className="font-medium text-sm text-foreground">{h.name}</p>
                              <p className="text-[11px] text-muted-foreground font-mono">{h.slug}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="text-[11px]">
                            {h.plan}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-sm text-muted-foreground">
                          {h.contactEmail || "—"}
                        </TableCell>
                        <TableCell>
                          <DashboardStatusBadge status={h.isActive ? "healthy" : "error"} />
                        </TableCell>
                        <TableCell className="hidden lg:table-cell text-right font-mono tabular-nums text-sm text-muted-foreground">
                          {h.patientCount ? compact.format(h.patientCount) : "—"}
                        </TableCell>
                        <TableCell className="hidden lg:table-cell text-right font-mono tabular-nums text-sm text-muted-foreground">
                          {h.staffCount ? compact.format(h.staffCount) : "—"}
                        </TableCell>
                        <TableCell className="hidden xl:table-cell text-right font-mono tabular-nums text-sm font-medium">
                          {h.revenue ? money.format(h.revenue) : "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Link href={`/super-admin/hospitals/${h.id}`}>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <ChevronRight className="h-4 w-4" />
                              </Button>
                            </Link>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}