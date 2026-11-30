import { AlertTriangle, ArrowLeft } from "lucide-react";
import { Button, PageHeader, SectionCard } from "@/components/ui";

export default function EmergencyModePage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="OPERATIONS / EMERGENCY"
        title="EMERGENCY MODE"
        subtitle="Fast-track patient intake - no friction"
        className="mb-0 border-destructive/30 bg-destructive-soft"
      />

      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <SectionCard title="Rapid Patient Intake" description="Captures the details needed to route an urgent arrival">
          <div className="space-y-5">
            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Patient Name</span>
              <input
                type="text"
                className="mt-2 h-11 w-full rounded-lg border border-border bg-card px-4 text-base text-foreground shadow-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                placeholder="Enter name"
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Critical Symptoms</span>
              <textarea
                className="mt-2 w-full rounded-lg border border-border bg-card px-4 py-3 text-base text-foreground shadow-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20"
                rows={4}
                placeholder="List critical symptoms..."
              />
            </label>

            <label className="block">
              <span className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Priority</span>
              <select className="mt-2 h-11 w-full rounded-lg border border-border bg-card px-4 text-base text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/20">
                <option>CRITICAL</option>
                <option>EMERGENCY</option>
                <option>URGENT</option>
              </select>
            </label>
          </div>

          <Button variant="destructive" className="mt-6 h-12 w-full text-base font-semibold">
            <AlertTriangle className="size-4" /> ⚠ ADMIT IMMEDIATELY
          </Button>

          <div className="mt-6 rounded-xl border border-destructive/30 bg-destructive-soft p-4">
            <p className="text-sm leading-relaxed text-destructive-soft-foreground">
              ✓ Priority queue override active
              <br />✓ Bypass registration
              <br />✓ Direct to triage
            </p>
          </div>
        </SectionCard>

        <div className="text-center">
          <Button variant="link" className="text-sm text-muted-foreground">
            <ArrowLeft className="size-4" /> Back to normal mode
          </Button>
        </div>
      </div>
    </div>
  );
}
