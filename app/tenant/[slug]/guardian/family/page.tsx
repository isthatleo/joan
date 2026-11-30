"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Shield, Users, Wallet } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";
import { ProfileModeToggle } from "@/components/ProfileModeToggle";

type FamilyData = {
  guardian: { fullName: string; email: string };
  familyMembers: Array<{ id: string; name: string; age: number; relationship: string; healthStatus: string; insuranceProvider?: string | null; nextAppointment?: string | null; outstandingAmount: number }>;
  coverage: { activePolicies: number; providers: string[]; outstandingAmount: number; recentPayments: Array<{ id: string; amount: number; method: string; status: string; processedAt?: string | null }> };
  currency: string;
  hasPatientRole?: boolean;
};

const HEALTH_TONES: Record<string, "success" | "warning" | "info" | "destructive" | "neutral"> = {
  excellent: "success",
  good: "success",
  fair: "warning",
  poor: "destructive",
};

export default function GuardianFamilyPage() {
  const params = useParams();
  const slug = params?.slug as string;
  const [data, setData] = useState<FamilyData | null>(null);

  useEffect(() => {
    fetch(`/api/tenant/${slug}/guardian/family`, { cache: "no-store", credentials: "include" }).then((res) => res.json()).then(setData);
  }, [slug]);

  if (!data) return <div className="flex min-h-64 items-center justify-center rounded-2xl border border-border bg-card text-sm text-muted-foreground">Loading family workspace...</div>;

  return (
    <div className="flex flex-col gap-6">
      <ProfileModeToggle currentMode="guardian" hasPatientRole={data.hasPatientRole} hasGuardianRole />
      <PageHeader
        eyebrow="Family Workspace"
        title="Family coverage and care overview"
        subtitle="Insurance visibility, outstanding balances, and care readiness in one place."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard title="Family members" value={data.familyMembers.length} icon={Users} tone="primary" />
        <StatCard title="Active policies" value={data.coverage.activePolicies} icon={Shield} tone="success" />
        <StatCard title="Outstanding" value={`${data.currency} ${data.coverage.outstandingAmount.toFixed(2)}`} icon={Wallet} tone="warning" />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <SectionCard title="Family members" description="Coverage and care readiness by profile" leadIcon={<Users className="h-4 w-4" />}>
          <div className="space-y-3">
            {data.familyMembers.map((member) => (
              <div key={member.id} className="rounded-xl border border-border bg-background p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-foreground">{member.name}</p>
                    <p className="text-sm text-muted-foreground">{member.relationship} • Age {member.age}</p>
                  </div>
                  <StatusPill tone={HEALTH_TONES[member.healthStatus] || "neutral"} withDot className="capitalize">{member.healthStatus}</StatusPill>
                </div>
                <div className="mt-3 grid gap-2 text-sm text-muted-foreground sm:grid-cols-3">
                  <p>{member.insuranceProvider || "No insurer"}</p>
                  <p>{member.nextAppointment ? new Date(member.nextAppointment).toLocaleDateString() : "No visit booked"}</p>
                  <p>{data.currency} {member.outstandingAmount.toFixed(2)}</p>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>

        <div className="flex flex-col gap-6">
          <SectionCard title="Coverage providers" description="Linked insurance policies" leadIcon={<Shield className="h-4 w-4" />}>
            <div className="flex flex-wrap gap-2">
              {data.coverage.providers.length ? data.coverage.providers.map((provider) => <span key={provider} className="rounded-full border border-border px-3 py-1 text-sm text-foreground">{provider}</span>) : <p className="text-sm text-muted-foreground">No linked insurance policies.</p>}
            </div>
          </SectionCard>

          <SectionCard title="Recent payments" description="Latest recorded transactions" leadIcon={<Wallet className="h-4 w-4" />}>
            <div className="space-y-3">
              {data.coverage.recentPayments.length ? data.coverage.recentPayments.map((payment) => (
                <div key={payment.id} className="rounded-xl border border-border bg-background p-4 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium text-foreground">{data.currency} {payment.amount.toFixed(2)}</p>
                    <StatusPill tone={payment.status === "paid" || payment.status === "completed" ? "success" : "warning"} className="capitalize">{payment.status}</StatusPill>
                  </div>
                  <p className="mt-1 text-muted-foreground">{payment.method.replace(/_/g, " ")}</p>
                  {payment.processedAt ? <p className="mt-1 text-muted-foreground">{new Date(payment.processedAt).toLocaleString()}</p> : null}
                </div>
              )) : <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">No recorded payments yet.</div>}
            </div>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
