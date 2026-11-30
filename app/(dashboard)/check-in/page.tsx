"use client";

import { useState } from "react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";
import { UserCheck, Clock, Users, CheckCircle } from "lucide-react";
import { PhoneNumberInput } from "@/components/forms/PhoneNumberInput";

export default function CheckInPage() {
  const [patientName, setPatientName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [checkedIn, setCheckedIn] = useState(false);

  const handleCheckIn = () => {
    if (patientName && phoneNumber) {
      setCheckedIn(true);
      setTimeout(() => {
        setCheckedIn(false);
        setPatientName("");
        setPhoneNumber("");
      }, 3000);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="WORKSPACE / CHECK-IN"
        title="Patient Check-in"
        subtitle="Fast patient intake and registration"
        className="mb-0"
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Checked In Today"
          value="45"
          subtitle="Total registrations"
          tone="info"
          icon={CheckCircle}
        />
        <StatCard
          title="Waiting"
          value="12"
          subtitle="In waiting room"
          tone="warning"
          icon={Clock}
        />
        <StatCard
          title="Being Served"
          value="5"
          subtitle="With doctors"
          tone="success"
          icon={Users}
        />
        <StatCard
          title="Avg Check-in Time"
          value="2.5 min"
          subtitle="Today"
          tone="primary"
          icon={UserCheck}
        />
      </div>

      <SectionCard title="Quick Patient Check-in" description="Capture arrival details and assign a queue number.">
        <div className="max-w-2xl space-y-4">
          <div>
            <label className="mb-2 block text-sm font-medium text-foreground">
              Patient Name
            </label>
            <input
              type="text"
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              placeholder="Enter patient name"
              className="w-full rounded-lg border border-border bg-background px-4 py-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-foreground">
              Phone Number
            </label>
            <PhoneNumberInput
              value={phoneNumber}
              onChange={setPhoneNumber}
              placeholder="Enter phone number"
              className="min-h-[3rem] border-border bg-background text-foreground"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium text-foreground">
                Appointment Type
              </label>
              <select className="h-11 w-full rounded-lg border border-border bg-background px-4 text-sm text-foreground">
                <option>General Checkup</option>
                <option>Follow-up</option>
                <option>Emergency</option>
                <option>Lab</option>
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-foreground">
                Department
              </label>
              <select className="h-11 w-full rounded-lg border border-border bg-background px-4 text-sm text-foreground">
                <option>General</option>
                <option>Pediatrics</option>
                <option>Surgery</option>
                <option>Lab</option>
              </select>
            </div>
          </div>

          <button
            onClick={handleCheckIn}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <UserCheck className="h-5 w-5" />
            Check In Patient
          </button>

          {checkedIn && (
            <div className="rounded-xl border border-success/30 bg-success-soft px-4 py-3">
              <p className="font-semibold text-success-soft-foreground">
                ✓ Patient checked in successfully!
              </p>
              <p className="mt-1 text-sm text-success-soft-foreground">
                Queue number assigned. Waiting time: ~15 minutes
              </p>
            </div>
          )}
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <SectionCard title="Recent Check-ins" description="Latest arrivals recorded at the desk.">
          <div className="space-y-3">
            {[
              { name: "Patient A", time: "10:15 AM", queue: "Q-045" },
              { name: "Jane Smith", time: "10:05 AM", queue: "Q-044" },
              { name: "Bob Wilson", time: "09:50 AM", queue: "Q-043" },
              { name: "Alice Brown", time: "09:35 AM", queue: "Q-042" },
            ].map((item, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-xl border border-border bg-background/60 px-4 py-3"
              >
                <div>
                  <p className="font-medium text-foreground">
                    {item.name}
                  </p>
                  <p className="text-sm text-muted-foreground tabular-nums">{item.time}</p>
                </div>
                <StatusPill tone="info" withDot className="tabular-nums">
                  {item.queue}
                </StatusPill>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard title="Waiting Room Status" description="Current load by department.">
          <div className="space-y-4">
            {[
              { dept: "General", patients: 8, wait: "12 min" },
              { dept: "Pediatrics", patients: 3, wait: "8 min" },
              { dept: "Lab", patients: 1, wait: "15 min" },
            ].map((item, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-border bg-muted/40 px-4 py-3"
              >
                <div className="mb-2 flex items-start justify-between gap-3">
                  <h4 className="font-semibold text-foreground">
                    {item.dept}
                  </h4>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    Wait: {item.wait}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-info-soft-foreground">
                  <Users className="h-4 w-4" />
                  <span className="font-semibold tabular-nums">
                    {item.patients} patients waiting
                  </span>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
