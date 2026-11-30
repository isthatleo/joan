"use client";

import { useParams } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { IntegrationManager } from "@/components/integrations/integration-manager";

export default function IntegrationsPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Workspace administration"
        title="Integrations"
        subtitle="Connect hospital-wide services and sync verified configuration across the tenant."
      />

      <IntegrationManager
        slug={slug}
        title="Hospital Service Integrations"
        description="Manage secure provider credentials for communication, automation, analytics, recruiting, AI, and data workflows."
      />
    </div>
  );
}
