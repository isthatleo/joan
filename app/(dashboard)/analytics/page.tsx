"use client";
import {
  Activity,
  Clock,
  DollarSign,
  Users,
} from "lucide-react";
import { Button, PageHeader, SectionCard, StatCard } from "@/components/ui";

export default function AnalyticsPage() {
  const hospitalStats = {
    patientsToday: 120,
    avgWaitTime: 18,
    bedOccupancy: 85,
    revenueToday: 8420,
    staffOnDuty: 45,
    appointmentsCompleted: 89
  };

  const departmentPerformance = [
    { name: "Emergency", patients: 45, avgWait: 12, satisfaction: 4.2 },
    { name: "Cardiology", patients: 32, avgWait: 25, satisfaction: 4.6 },
    { name: "ICU", patients: 18, avgWait: 5, satisfaction: 4.8 },
    { name: "Pediatrics", patients: 25, avgWait: 15, satisfaction: 4.7 }
  ];

  const hourlyTraffic = [
    { hour: "08:00", patients: 12 },
    { hour: "10:00", patients: 28 },
    { hour: "12:00", patients: 35 },
    { hour: "14:00", patients: 42 },
    { hour: "16:00", patients: 38 },
    { hour: "18:00", patients: 22 }
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="WORKSPACE / ANALYTICS"
        title="Hospital Analytics"
        subtitle="Performance insights and operational metrics"
        className="mb-0"
        actions={
          <>
            <select
              aria-label="Reporting period"
              className="h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
            >
              <option>Last 24 hours</option>
              <option>Last 7 days</option>
              <option>Last 30 days</option>
            </select>
            <Button>Export Report</Button>
          </>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Patients Today"
          value={hospitalStats.patientsToday}
          subtitle="from yesterday"
          icon={Users}
          tone="info"
          trend={{ value: "+12%", direction: "up" }}
        />
        <StatCard
          title="Avg Wait Time"
          value={`${hospitalStats.avgWaitTime}min`}
          subtitle="from yesterday"
          icon={Clock}
          tone="warning"
          trend={{ value: "+3min", direction: "down" }}
        />
        <StatCard
          title="Bed Occupancy"
          value={`${hospitalStats.bedOccupancy}%`}
          subtitle="Optimal range"
          icon={Activity}
          tone="success"
        />
        <StatCard
          title="Revenue Today"
          value={`$${hospitalStats.revenueToday.toLocaleString()}`}
          subtitle="from yesterday"
          icon={DollarSign}
          tone="primary"
          trend={{ value: "+8%", direction: "up" }}
        />
      </div>

      <SectionCard title="Department Performance" description="Volume, wait time and satisfaction by service line">
        <div className="grid gap-4 md:grid-cols-2">
          {departmentPerformance.map((dept, index) => (
            <div key={index} className="rounded-xl border border-border bg-muted/20 p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-foreground">{dept.name}</h3>
                <span className="text-xs tabular-nums text-muted-foreground">{dept.patients} patients</span>
              </div>
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Avg Wait Time</span>
                  <span className="font-medium tabular-nums text-foreground">{dept.avgWait} min</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Satisfaction</span>
                  <span className="font-medium tabular-nums text-foreground">{dept.satisfaction}/5.0 ⭐</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-2 rounded-full bg-primary"
                    style={{ width: `${(dept.satisfaction / 5) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Hourly Patient Traffic" description="Arrival volume by time block">
          <div className="space-y-3">
            {hourlyTraffic.map((hour, index) => (
              <div key={index} className="flex items-center gap-3">
                <span className="w-14 shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{hour.hour}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-2 rounded-full bg-primary"
                    style={{ width: `${(hour.patients / 50) * 100}%` }}
                  />
                </div>
                <span className="w-10 shrink-0 text-right text-sm font-medium tabular-nums text-foreground">{hour.patients}</span>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard title="Staff & Resource Metrics" description="Current operating position">
          <div className="space-y-2">
            {[
              { label: "Staff on Duty", value: hospitalStats.staffOnDuty, tone: "text-primary-soft-foreground" },
              { label: "Appointments Completed", value: hospitalStats.appointmentsCompleted, tone: "text-success-soft-foreground" },
              { label: "Patient Satisfaction", value: "4.6/5.0", tone: "text-info-soft-foreground" },
              { label: "Equipment Utilization", value: "87%", tone: "text-primary-soft-foreground" },
            ].map((metric) => (
              <div
                key={metric.label}
                className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/20 px-4 py-3"
              >
                <span className="text-sm font-medium text-foreground">{metric.label}</span>
                <span className={`text-base font-semibold tabular-nums ${metric.tone}`}>{metric.value}</span>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Key Insights & Trends" description="Signals for operational review">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-info/20 bg-info-soft p-4">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-info-soft-foreground">Peak Hours</h3>
            <p className="mt-2 text-sm leading-relaxed text-foreground">
              Highest patient traffic between 12:00-16:00. Consider additional staffing during peak hours.
            </p>
          </div>
          <div className="rounded-xl border border-success/20 bg-success-soft p-4">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-success-soft-foreground">Performance</h3>
            <p className="mt-2 text-sm leading-relaxed text-foreground">
              Emergency department showing excellent response times. Keep up the great work!
            </p>
          </div>
          <div className="rounded-xl border border-warning/20 bg-warning-soft p-4">
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-warning-soft-foreground">Improvement Area</h3>
            <p className="mt-2 text-sm leading-relaxed text-foreground">
              Cardiology wait times have increased. Consider process optimization.
            </p>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
