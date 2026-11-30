"use client";

import Link from "next/link";
import { useTenantPath } from "@/hooks/useTenantPath";
import { UserSettingsWorkspace } from "@/components/settings/UserSettingsWorkspace";
import { SectionCard } from "@/components/ui";

export default function ReceptionSettingsPage() {
  const tenantPath = useTenantPath();

  return (
    <div className="flex flex-col gap-6">
      <UserSettingsWorkspace
        heading="Reception User Settings"
        subtitle="Manage your personal workspace preferences and emergency-response guidance from one place."
        scopeLabel="Reception Account"
        landingPageOptions={[
          { value: "dashboard", label: "Dashboard" },
          { value: "appointments", label: "Appointments" },
          { value: "check-in", label: "Check-in" },
          { value: "queue", label: "Queue" },
          { value: "messages", label: "Messages" },
        ]}
      />

      <SectionCard
        title="Emergency Tutorial"
        description="Reopen the emergency tutorial whenever you need to review alert creation, team dispatch, and incident closure."
        actions={
          <Link href={tenantPath("/emergency?tutorial=1")} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition hover:opacity-90">
            Open emergency tutorial
          </Link>
        }
      >
        <p className="text-sm text-muted-foreground">Reception emergency quick guide</p>
      </SectionCard>
    </div>
  );
}
