import { NextResponse } from "next/server";

import { getProvisioningCatalog } from "@/lib/platform-billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public, read-only view of the same commercial catalogue used for provisioning. */
export async function GET() {
  const catalog = await getProvisioningCatalog();
  const plans = catalog
    .filter((plan) => plan.isActive)
    .map((plan) => ({
      id: plan.id,
      code: plan.code,
      name: plan.name,
      description: plan.description || "",
      currency: plan.currency,
      monthlyPrice: plan.prices.find((price) => price.billingInterval === "monthly")?.amount || "0.00",
      yearlyPrice: plan.prices.find((price) => price.billingInterval === "annual")?.amount || "0.00",
      setupAmount: plan.prices.find((price) => price.billingInterval === "implementation")?.amount || "0.00",
      perpetualAmount: plan.prices.find((price) => price.billingInterval === "perpetual")?.amount || "0.00",
      maintenancePercent: plan.maintenancePercent,
      staffLimit: plan.staffLimit || 0,
      clientLimit: plan.clientLimit || 0,
      storageGb: plan.storageGb || 0,
      supportLevel: plan.supportLevel || "standard",
      features: plan.features,
      modules: plan.modules,
      setupItems: plan.setupItems,
    }));

  return NextResponse.json({ plans });
}
