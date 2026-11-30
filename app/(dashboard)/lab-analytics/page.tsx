"use client";

import { AlertTriangle, CheckCircle2, Clock3, TestTube } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

export default function LabAnalyticsPage() {
  const labStats = {
    testsToday: 145,
    avgProcessingTime: 45,
    completedTests: 132,
    pendingTests: 13,
    errorRate: 0.8,
    criticalResults: 5
  };

  const testPerformance = [
    { test: "CBC", count: 45, avgTime: 30, accuracy: 99.2 },
    { test: "Lipid Panel", count: 32, avgTime: 45, accuracy: 98.8 },
    { test: "Liver Function", count: 28, avgTime: 40, accuracy: 99.5 },
    { test: "Thyroid Panel", count: 25, avgTime: 50, accuracy: 98.9 },
    { test: "Urinalysis", count: 15, avgTime: 25, accuracy: 99.7 }
  ];

  const dailyWorkload = [
    { day: "Mon", tests: 142 },
    { day: "Tue", tests: 158 },
    { day: "Wed", tests: 134 },
    { day: "Thu", tests: 167 },
    { day: "Fri", tests: 145 },
    { day: "Sat", tests: 89 },
    { day: "Sun", tests: 67 }
  ];

  const equipmentStatus = [
    { name: "Hematology Analyzer", status: "operational", uptime: 99.5, lastMaintenance: "2026-03-15" },
    { name: "Chemistry Analyzer", status: "operational", uptime: 98.8, lastMaintenance: "2026-03-20" },
    { name: "Microscope", status: "operational", uptime: 100, lastMaintenance: "2026-04-01" },
    { name: "Centrifuge", status: "maintenance", uptime: 95.2, lastMaintenance: "2026-04-10" }
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="ANALYTICS / LABORATORY"
        title="Lab Analytics"
        subtitle="Laboratory performance metrics and insights"
        className="mb-0"
        actions={
          <>
            <select className="h-10 rounded-lg border border-border bg-card px-3 text-sm text-foreground outline-none">
              <option>Last 7 days</option>
              <option>Last 30 days</option>
              <option>Last 3 months</option>
            </select>
            <button className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
              Export Report
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Tests Today"
          value={labStats.testsToday}
          subtitle="vs. yesterday"
          trend={{ value: "+12%", direction: "up" }}
          icon={TestTube}
          tone="primary"
        />
        <StatCard
          title="Avg Processing Time"
          value={`${labStats.avgProcessingTime}min`}
          subtitle="5 min faster than last week"
          icon={Clock3}
          tone="success"
        />
        <StatCard
          title="Completion Rate"
          value={`${Math.round((labStats.completedTests / labStats.testsToday) * 100)}%`}
          subtitle="Excellent performance"
          icon={CheckCircle2}
          tone="success"
        />
        <StatCard
          title="Error Rate"
          value={`${labStats.errorRate}%`}
          subtitle="Below target"
          icon={AlertTriangle}
          tone="warning"
        />
      </div>

      <SectionCard title="Test Performance by Type" description="Volume, turnaround, and accuracy by assay">
        <div className="space-y-3">
          {testPerformance.map((test) => (
            <div key={test.test} className="rounded-lg border border-border bg-background/40 px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">{test.test}</p>
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                    <span>{test.count} tests</span>
                    <span>Avg: {test.avgTime}min</span>
                    <span>Accuracy: {test.accuracy}%</span>
                  </div>
                </div>
                <div className="h-2 w-32 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${test.accuracy}%` }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard title="Weekly Test Volume" description="Tests processed per day">
          <div className="space-y-3">
            {dailyWorkload.map((day) => (
              <div key={day.day} className="flex items-center gap-4">
                <span className="w-10 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  {day.day}
                </span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${(day.tests / 170) * 100}%` }}
                  />
                </div>
                <span className="w-12 text-right text-sm font-medium text-foreground tabular-nums">{day.tests}</span>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard title="Equipment Status" description="Instrument availability and uptime">
          <div className="space-y-3">
            {equipmentStatus.map((equipment) => (
              <div key={equipment.name} className="rounded-lg border border-border bg-background/40 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium text-foreground">{equipment.name}</p>
                  <StatusPill
                    tone={equipment.status === "operational" ? "success" : "warning"}
                    withDot
                    className="capitalize"
                  >
                    {equipment.status}
                  </StatusPill>
                </div>
                <p className="mt-2 text-xs text-muted-foreground tabular-nums">
                  Uptime: {equipment.uptime}% · Last maintenance: {equipment.lastMaintenance}
                </p>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Quality Metrics & Alerts" description="Weekly quality review">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-success/20 bg-success-soft px-4 py-3 text-success-soft-foreground">
            <h3 className="text-sm font-semibold uppercase tracking-[0.12em]">Quality Control</h3>
            <p className="mt-2 text-sm">
              All quality control checks passed for the week. Equipment calibration within acceptable ranges.
            </p>
          </div>
          <div className="rounded-lg border border-info/20 bg-info-soft px-4 py-3 text-info-soft-foreground">
            <h3 className="text-sm font-semibold uppercase tracking-[0.12em]">Turnaround Time</h3>
            <p className="mt-2 text-sm">
              Average TAT improved by 8% this month. STAT results delivered within 30 minutes 95% of the time.
            </p>
          </div>
          <div className="rounded-lg border border-warning/20 bg-warning-soft px-4 py-3 text-warning-soft-foreground">
            <h3 className="text-sm font-semibold uppercase tracking-[0.12em]">Reagent Inventory</h3>
            <p className="mt-2 text-sm">
              3 reagents are below minimum stock levels. Consider reordering CBC reagent and glucose strips.
            </p>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
