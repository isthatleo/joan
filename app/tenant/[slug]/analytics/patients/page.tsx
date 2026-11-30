"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Calendar,
  Download,
  Filter,
  Heart,
  ImageDown,
  Loader2,
  PieChart,
  RefreshCw,
  TrendingUp,
  UserCheck,
  Users,
} from "lucide-react";
import { exportElementAsJpeg, exportElementAsPdf, exportElementAsPng } from "@/lib/export/page-export";
import { Card, CardContent, SectionCard, StatCard } from "@/components/ui";
import { DashboardMasthead } from "@/components/zyraos-dashboard";

type TimeRange = "7d" | "30d" | "90d" | "1y";

interface PatientAnalytics {
  generatedAt: string;
  timeRange: TimeRange;
  totalPatients: number;
  activePatients: number;
  newPatientsThisMonth: number;
  patientGrowth: number;
  avgAge: number;
  genderDistribution: {
    male: number;
    female: number;
    other: number;
  };
  ageGroups: {
    "0-18": number;
    "19-35": number;
    "36-55": number;
    "56+": number;
  };
  appointmentStats: {
    totalAppointments: number;
    completedAppointments: number;
    noShowRate: number;
    avgWaitTime: number;
  };
  healthMetrics: {
    avgLengthOfStay: number;
    readmissionRate: number;
    patientSatisfaction: number;
    chronicConditions: number;
  };
  careQuality: {
    excellentCare: number;
    needsAttention: number;
    preventiveCare: number;
    chronicManagement: number;
  };
  monthlyTrends: Array<{
    month: string;
    newPatients: number;
    totalPatients: number;
    appointments: number;
  }>;
  topDiagnoses: Array<{ label: string; count: number }>;
}

const TIME_RANGE_LABELS: Record<TimeRange, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  "1y": "Last year",
};

const EMPTY_ANALYTICS: PatientAnalytics = {
  generatedAt: new Date().toISOString(),
  timeRange: "30d",
  totalPatients: 0,
  activePatients: 0,
  newPatientsThisMonth: 0,
  patientGrowth: 0,
  avgAge: 0,
  genderDistribution: { male: 0, female: 0, other: 0 },
  ageGroups: { "0-18": 0, "19-35": 0, "36-55": 0, "56+": 0 },
  appointmentStats: { totalAppointments: 0, completedAppointments: 0, noShowRate: 0, avgWaitTime: 0 },
  healthMetrics: { avgLengthOfStay: 0, readmissionRate: 0, patientSatisfaction: 0, chronicConditions: 0 },
  careQuality: { excellentCare: 0, needsAttention: 0, preventiveCare: 0, chronicManagement: 0 },
  monthlyTrends: [],
  topDiagnoses: [],
};

function formatNumber(value: number) {
  return new Intl.NumberFormat().format(value || 0);
}

function formatPercent(value: number) {
  return `${Number(value || 0).toFixed(1).replace(".0", "")}%`;
}

function safeWidth(value: number) {
  return `${Math.max(0, Math.min(100, Number(value) || 0))}%`;
}

function fileSafeDate() {
  return new Date().toISOString().slice(0, 10);
}

function growthTrend(change?: number) {
  if (change === undefined) return undefined;
  return {
    value: formatPercent(Math.abs(change)),
    direction: change > 0 ? ("up" as const) : change < 0 ? ("down" as const) : ("neutral" as const),
  };
}

function DistributionRow({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-background p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <span className="min-w-0 text-sm font-medium text-foreground">{label}</span>
        <span className="text-sm text-muted-foreground">{formatPercent(value)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: safeWidth(value) }} />
      </div>
    </div>
  );
}

function DefinitionRow({ label, value, valueClass }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="min-w-0 text-muted-foreground">{label}</span>
      <span className={`font-semibold tabular-nums ${valueClass || ""}`}>{value}</span>
    </div>
  );
}

export default function PatientAnalyticsPage() {
  const params = useParams();
  const slug = String(params?.slug || "");
  const reportRef = useRef<HTMLDivElement | null>(null);
  const [analytics, setAnalytics] = useState<PatientAnalytics>(EMPTY_ANALYTICS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState<"pdf" | "png" | "jpg" | null>(null);
  const [timeRange, setTimeRange] = useState<TimeRange>("30d");
  const [error, setError] = useState<string | null>(null);

  const maxTrendValue = useMemo(
    () => Math.max(1, ...analytics.monthlyTrends.map((trend) => Math.max(trend.newPatients, trend.appointments))),
    [analytics.monthlyTrends],
  );

  const fetchPatientAnalytics = async (showRefresh = false) => {
    if (!slug) return;
    if (showRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/tenant/${slug}/analytics/patients?timeRange=${timeRange}`, {
        credentials: "include",
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Failed to fetch patient analytics");
      setAnalytics({ ...EMPTY_ANALYTICS, ...data });
    } catch (fetchError: any) {
      console.error("Failed to fetch patient analytics:", fetchError);
      setError(fetchError?.message || "Failed to fetch patient analytics");
      setAnalytics(EMPTY_ANALYTICS);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    void fetchPatientAnalytics(false);
  }, [slug, timeRange]);

  const exportReport = async (format: "pdf" | "png" | "jpg") => {
    if (!reportRef.current) return;
    setExporting(format);
    const filename = `patient-analytics-${slug || "tenant"}-${TIME_RANGE_LABELS[timeRange].toLowerCase().replace(/\s+/g, "-")}-${fileSafeDate()}`;

    try {
      if (format === "pdf") await exportElementAsPdf(reportRef.current, `${filename}.pdf`);
      if (format === "png") await exportElementAsPng(reportRef.current, `${filename}.png`);
      if (format === "jpg") await exportElementAsJpeg(reportRef.current, `${filename}.jpg`);
    } catch (exportError) {
      console.error("Failed to export patient analytics:", exportError);
      setError("Failed to export report. Try again.");
    } finally {
      setExporting(null);
    }
  };

  const controlClass = "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-muted disabled:opacity-60";

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <DashboardMasthead
        eyebrow="Patient Analytics"
        title="Patient Insights & Demographics"
        description="Real-time patient-role population, appointment, demographic, and care-quality analytics."
        actions={
          <button
            type="button"
            onClick={() => fetchPatientAnalytics(true)}
            disabled={refreshing || loading}
            className={controlClass}
          >
            <RefreshCw className={`size-4 ${refreshing || loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        }
      />

      <SectionCard
        title="Report filters and exports"
        description="Choose the reporting window and download the current view."
        leadIcon={<Filter className="size-4" />}
        actions={
          <>
            <select
              value={timeRange}
              onChange={(event) => setTimeRange(event.target.value as TimeRange)}
              className="h-10 min-w-36 rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:border-primary/50"
            >
              {Object.entries(TIME_RANGE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => exportReport("pdf")}
              disabled={loading || Boolean(exporting)}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60"
            >
              {exporting === "pdf" ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              Export Report
            </button>
            <button
              type="button"
              onClick={() => exportReport("png")}
              disabled={loading || Boolean(exporting)}
              className={controlClass}
            >
              {exporting === "png" ? <Loader2 className="size-4 animate-spin" /> : <ImageDown className="size-4" />}
              PNG
            </button>
            <button
              type="button"
              onClick={() => exportReport("jpg")}
              disabled={loading || Boolean(exporting)}
              className={controlClass}
            >
              {exporting === "jpg" ? <Loader2 className="size-4 animate-spin" /> : <ImageDown className="size-4" />}
              JPG
            </button>
          </>
        }
      >
        <span className="sr-only">Choose a reporting window and download the current patient analytics view.</span>
      </SectionCard>

      {error ? (
        <SectionCard className="border-destructive/30 bg-destructive/10 text-sm text-destructive">{error}</SectionCard>
      ) : null}

      {loading ? (
        <SectionCard className="flex min-h-[40vh] items-center justify-center">
          <Loader2 className="size-6 animate-spin text-primary" />
        </SectionCard>
      ) : (
        <div ref={reportRef} className="flex min-w-0 flex-col gap-6 bg-background">
          <SectionCard className="text-sm text-muted-foreground">
            Showing {TIME_RANGE_LABELS[timeRange].toLowerCase()} for tenant patient-role users only. Generated {new Date(analytics.generatedAt).toLocaleString()}.
          </SectionCard>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              title="Total Patients"
              value={formatNumber(analytics.totalPatients)}
              trend={growthTrend(analytics.patientGrowth)}
              icon={Users}
              tone="info"
              subtitle={`${formatNumber(analytics.activePatients)} currently active`}
            />
            <StatCard
              title="New Patients"
              value={formatNumber(analytics.newPatientsThisMonth)}
              trend={growthTrend(analytics.patientGrowth)}
              icon={UserCheck}
              tone="success"
              subtitle={TIME_RANGE_LABELS[timeRange]}
            />
            <StatCard
              title="Average Age"
              value={`${analytics.avgAge || 0} years`}
              icon={Heart}
              tone="primary"
              subtitle="Based on recorded DOB"
            />
            <StatCard
              title="Patient Satisfaction"
              value={formatPercent(analytics.healthMetrics.patientSatisfaction)}
              icon={TrendingUp}
              tone="warning"
              subtitle="Resolved patient feedback rate"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <SectionCard
              title="Gender Distribution"
              description="Patient population by recorded gender."
              leadIcon={<PieChart className="size-4" />}
            >
              <div className="space-y-3">
                <DistributionRow label="Male" value={analytics.genderDistribution.male} color="bg-blue-500" />
                <DistributionRow label="Female" value={analytics.genderDistribution.female} color="bg-pink-500" />
                <DistributionRow label="Other / Not recorded" value={analytics.genderDistribution.other} color="bg-purple-500" />
              </div>
            </SectionCard>

            <SectionCard
              title="Age Distribution"
              description="Share of patients by age band."
              leadIcon={<Activity className="size-4" />}
            >
              <div className="space-y-3">
                {Object.entries(analytics.ageGroups).map(([ageGroup, percentage]) => (
                  <DistributionRow key={ageGroup} label={`${ageGroup} years`} value={percentage} color="bg-green-500" />
                ))}
              </div>
            </SectionCard>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-4">
            <SectionCard title="Appointment Metrics" description="Volume, completion, and access." leadIcon={<Calendar className="size-4" />}>
              <div className="space-y-3">
                <DefinitionRow label="Total Appointments" value={formatNumber(analytics.appointmentStats.totalAppointments)} />
                <DefinitionRow label="Completed" value={formatNumber(analytics.appointmentStats.completedAppointments)} valueClass="text-success-soft-foreground" />
                <DefinitionRow label="No-Show Rate" value={formatPercent(analytics.appointmentStats.noShowRate)} valueClass="text-destructive" />
                <DefinitionRow label="Avg Wait Time" value={`${analytics.appointmentStats.avgWaitTime || 0} min`} />
              </div>
            </SectionCard>

            <SectionCard title="Health Outcomes" description="Clinical and patient-reported indicators." leadIcon={<Heart className="size-4" />}>
              <div className="space-y-3">
                <DefinitionRow label="Avg Length of Stay" value={`${analytics.healthMetrics.avgLengthOfStay || 0} days`} />
                <DefinitionRow label="Readmission Rate" value={formatPercent(analytics.healthMetrics.readmissionRate)} valueClass="text-warning-soft-foreground" />
                <DefinitionRow label="Chronic Conditions" value={formatPercent(analytics.healthMetrics.chronicConditions)} />
                <DefinitionRow label="Patient Satisfaction" value={formatPercent(analytics.healthMetrics.patientSatisfaction)} valueClass="text-success-soft-foreground" />
              </div>
            </SectionCard>

            <SectionCard title="Monthly Trends" description="Recent patient and appointment movement." leadIcon={<TrendingUp className="size-4" />} className="sm:col-span-2">
              <div className="space-y-3">
                {analytics.monthlyTrends.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No monthly trend data available.</p>
                ) : (
                  analytics.monthlyTrends.slice(-4).map((trend) => (
                    <Card key={trend.month} className="min-w-0 bg-background">
                      <CardContent className="pt-4">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-medium text-foreground">{trend.month}</p>
                          <span className="text-xs text-muted-foreground">{formatNumber(trend.totalPatients)} total</span>
                        </div>
                        <div className="space-y-2">
                          <div>
                            <div className="mb-1 flex justify-between text-xs"><span>New patients</span><span className="font-semibold text-success-soft-foreground">+{formatNumber(trend.newPatients)}</span></div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-success" style={{ width: `${(trend.newPatients / maxTrendValue) * 100}%` }} /></div>
                          </div>
                          <div>
                            <div className="mb-1 flex justify-between text-xs"><span>Appointments</span><span className="font-semibold text-info-soft-foreground">{formatNumber(trend.appointments)}</span></div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-info" style={{ width: `${(trend.appointments / maxTrendValue) * 100}%` }} /></div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))
                )}
              </div>
            </SectionCard>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.2fr]">
            <SectionCard title="Care Quality Indicators" description="Quality signals derived from patient feedback and records." leadIcon={<AlertTriangle className="size-4" />}>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {[
                  ["Excellent Care", analytics.careQuality.excellentCare, "bg-success", "Resolved patient feedback"],
                  ["Needs Attention", analytics.careQuality.needsAttention, "bg-warning", "Open patient feedback"],
                  ["Preventive Care", analytics.careQuality.preventiveCare, "bg-info", "No structured source yet"],
                  ["Chronic Management", analytics.careQuality.chronicManagement, "bg-primary", "Patients with recorded conditions"],
                ].map(([label, value, dot, subtitle]) => (
                  <div key={String(label)} className="min-w-0 rounded-lg border border-border bg-background p-4">
                    <div className="mb-2 flex items-center gap-2">
                      <span className={`size-3 shrink-0 rounded-full ${String(dot)}`} />
                      <span className="min-w-0 text-sm font-medium text-foreground">{label}</span>
                    </div>
                    <p className="text-2xl font-bold tabular-nums text-foreground">{formatPercent(Number(value))}</p>
                    <p className="text-xs text-muted-foreground">{subtitle}</p>
                  </div>
                ))}
              </div>
            </SectionCard>

            <SectionCard title="Top Diagnoses & Conditions" description="Most frequently recorded patient conditions." leadIcon={<Activity className="size-4" />}>
              <div className="space-y-3">
                {analytics.topDiagnoses.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No diagnoses or patient conditions recorded for this tenant yet.</p>
                ) : (
                  analytics.topDiagnoses.map((item, index) => (
                    <div key={item.label} className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary-soft-foreground">{index + 1}</span>
                        <p className="truncate text-sm font-medium text-foreground">{item.label}</p>
                      </div>
                      <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-foreground">{formatNumber(item.count)} cases</span>
                    </div>
                  ))
                )}
              </div>
            </SectionCard>
          </div>
        </div>
      )}
    </div>
  );
}
