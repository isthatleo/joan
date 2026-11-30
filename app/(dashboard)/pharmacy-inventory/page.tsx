"use client";
import { AlertCircle, ClipboardList, Package } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";
import { useInventory, usePrescriptions } from "@/hooks/use-queries";

export default function PharmacyPage() {
  const { data: prescriptions } = usePrescriptions();
  const { data: inventory } = useInventory();

  const pending = prescriptions?.filter((p: any) => p.status === "pending").length || 0;
  const lowStock = inventory?.filter((i: any) => parseInt(i.stock) < 10).length || 0;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="OPERATIONS / PHARMACY"
        title="Pharmacy"
        subtitle="Prescription queue and current stock position"
        className="mb-0"
      />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard
          title="Pending Prescriptions"
          value={pending}
          icon={ClipboardList}
          tone="warning"
        />
        <StatCard
          title="Low Stock Items"
          value={lowStock}
          subtitle="Below reorder threshold"
          icon={AlertCircle}
          tone="destructive"
        />
        <StatCard
          title="Total Inventory"
          value={inventory?.length || 0}
          icon={Package}
          tone="info"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Prescriptions" description="Most recent queue entries" flush>
          <div className="divide-y divide-border">
            {prescriptions?.slice(0, 5).map((p: any) => (
              <div key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <span className="font-mono text-xs text-foreground">{p.id}</span>
                <StatusPill
                  tone={p.status === "dispensed" ? "success" : p.status === "pending" ? "warning" : "info"}
                  withDot
                >
                  {p.status}
                </StatusPill>
              </div>
            ))}
          </div>
        </SectionCard>

        <SectionCard title="Inventory" description="Stock on hand" flush>
          <div className="divide-y divide-border">
            {inventory?.slice(0, 5).map((item: any) => (
              <div key={item.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <span className="truncate text-sm font-medium text-foreground">{item.name}</span>
                <StatusPill tone={parseInt(item.stock) < 10 ? "destructive" : "success"} withDot>
                  {item.stock} units
                </StatusPill>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
