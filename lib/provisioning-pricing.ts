/**
 * Joan's commercial provisioning catalog.
 *
 * The structure follows the Zyraos model: an edition has a mandatory
 * onboarding/setup fee and optional access cadences (monthly, annual or
 * perpetual). The access price and the setup fee are separate invoices, so a
 * workspace can be invoiced for implementation even before a recurring plan
 * starts.
 *
 * This module is deliberately free of database imports. The DB layer loads the
 * rows and these pure functions shape them, which keeps the wizard, public
 * pricing page and provisioning billing on exactly the same rules.
 */

export const ACCESS_INTERVALS = ["monthly", "annual", "perpetual"] as const;

export type AccessInterval = (typeof ACCESS_INTERVALS)[number];

export function isAccessInterval(value: unknown): value is AccessInterval {
  return ACCESS_INTERVALS.includes(String(value ?? "").trim().toLowerCase() as AccessInterval);
}

export type PriceRecord = {
  billingInterval: string;
  amount: string | number;
  currency: string;
  isActive: boolean;
  isStartingPrice?: boolean | null;
};

export type SetupItemRecord = {
  name: string;
  amount: string | number;
  description?: string | null;
  displayOrder?: number | null;
};

export type CommercialPlanInput = {
  /** Subscription plan id, used as the invoice foreign key. */
  id: string;
  /** Commercial catalogue id, used for price/setup rows. */
  commercialId: string;
  code: string;
  name: string;
  currency: string;
  isActive: boolean;
  features: string[];
  modules: string[];
  maintenancePercent?: number | string | null;
  staffLimit?: number | string | null;
  clientLimit?: number | string | null;
  storageGb?: number | string | null;
  supportLevel?: string | null;
  prices: PriceRecord[];
  setupItems: SetupItemRecord[];
};

export type SetupQuoteItem = {
  name: string;
  amount: string;
  description?: string | null;
};

export type SetupQuote = {
  amount: string;
  currency: string;
  items: SetupQuoteItem[];
  source: "implementation_price" | "setup_items" | "none";
};

export type AccessOption = {
  interval: AccessInterval;
  amount: string;
  currency: string;
  isRecurring: boolean;
  isStartingPrice: boolean;
  maintenance: { amount: string; currency: string; percent: string } | null;
};

export type ProvisioningQuote = {
  setup: SetupQuote;
  access: AccessOption | null;
  plan: CommercialPlanInput;
};

function money(value: string | number | null | undefined): string {
  const amount = Number(value ?? 0);
  const normalized = Number.isFinite(amount) ? amount : 0;
  return (Math.round((normalized + Number.EPSILON) * 100) / 100).toFixed(2);
}

export function normalizeCurrency(value: unknown, fallback = "USD"): string {
  const currency = String(value ?? "").trim().toUpperCase();
  return /^[A-Z]{3}$/.test(currency) ? currency : fallback;
}

function activePrice(plan: CommercialPlanInput, interval: string): PriceRecord | null {
  const price = plan.prices.find(
    (entry) =>
      String(entry.billingInterval).trim().toLowerCase() === interval &&
      entry.isActive !== false &&
      Number(entry.amount) > 0,
  );
  return price || null;
}

/** The mandatory onboarding fee: an explicit implementation price wins. */
export function setupQuoteForPlan(plan: CommercialPlanInput, fallbackCurrency?: string): SetupQuote {
  const explicit = activePrice(plan, "implementation");
  const items = [...plan.setupItems]
    .sort((a, b) => Number(a.displayOrder ?? 0) - Number(b.displayOrder ?? 0))
    .map((item) => ({
      name: item.name,
      amount: money(item.amount),
      description: item.description || null,
    }));

  if (explicit) {
    return {
      amount: money(explicit.amount),
      currency: normalizeCurrency(explicit.currency, fallbackCurrency || plan.currency),
      items,
      source: "implementation_price",
    };
  }

  const total = items.reduce((sum, item) => sum + Number(item.amount), 0);
  if (total <= 0) {
    return {
      amount: "0.00",
      currency: normalizeCurrency(fallbackCurrency || plan.currency),
      items: [],
      source: "none",
    };
  }

  return {
    amount: money(total),
    currency: normalizeCurrency(fallbackCurrency || plan.currency),
    items,
    source: "setup_items",
  };
}

/** The recurring or one-off access options offered for an edition. */
export function accessOptionsForPlan(plan: CommercialPlanInput): AccessOption[] {
  const options: AccessOption[] = [];
  const maintenance = activePrice(plan, "maintenance");

  for (const interval of ACCESS_INTERVALS) {
    const price = activePrice(plan, interval);
    if (!price) continue;
    options.push({
      interval,
      amount: money(price.amount),
      currency: normalizeCurrency(price.currency, plan.currency),
      isRecurring: interval !== "perpetual",
      isStartingPrice: Boolean(price.isStartingPrice),
      maintenance:
        interval === "perpetual" && maintenance
          ? {
              amount: money(maintenance.amount),
              currency: normalizeCurrency(maintenance.currency, plan.currency),
              percent: String(plan.maintenancePercent ?? "0"),
            }
          : null,
    });
  }

  return options;
}

export function resolveProvisioningQuote(
  plan: CommercialPlanInput,
  interval?: string | null,
): ProvisioningQuote {
  const setup = setupQuoteForPlan(plan);
  if (Number(setup.amount) <= 0) {
    throw new Error(`"${plan.name}" has no onboarding fee configured and cannot be provisioned`);
  }

  const normalized = String(interval ?? "").trim().toLowerCase();
  if (!normalized) return { setup, access: null, plan };

  if (!isAccessInterval(normalized)) {
    throw new Error(`"${normalized}" is not a valid billing interval`);
  }

  const access = accessOptionsForPlan(plan).find((option) => option.interval === normalized);
  if (!access) {
    throw new Error(`"${plan.name}" is not offered on a ${normalized} billing cycle`);
  }

  return { setup, access, plan };
}

export function cadenceLabel(interval: string | null | undefined): string {
  const normalized = String(interval ?? "").trim().toLowerCase();
  if (normalized === "annual") return "Annual";
  if (normalized === "perpetual") return "Perpetual licence";
  if (normalized === "implementation") return "One-time setup";
  return "Monthly";
}

export function cadenceDetail(interval: string | null | undefined): string {
  const normalized = String(interval ?? "").trim().toLowerCase();
  if (normalized === "annual") return "Billed once a year";
  if (normalized === "perpetual") return "One payment, indefinite use";
  return "Billed every month";
}

/**
 * Itemised implementation phases. The same five phases are used for every
 * edition; their amounts scale with the setup fee so the invoice breakdown
 * always adds up to the fee exactly.
 */
export function setupPhaseBreakdown(setupAmount: string | number): SetupQuoteItem[] {
  const total = Math.round(Number(money(setupAmount)) * 100);
  const weights = [15, 25, 20, 25, 15];
  const definitions = [
    ["Discovery & requirements", "Confirm workflows, departments and reporting needs."],
    ["Workspace configuration", "Configure roles, modules, branding and operational settings."],
    ["Data migration & reconciliation", "Load and reconcile existing records with the care team."],
    ["Team onboarding & training", "Train administrators and clinical staff on their workflows."],
    ["Go-live support", "Support the first days of live use and resolve setup issues."],
  ] as const;

  let allocated = 0;
  return definitions.map(([name, description], index) => {
    const isLast = index === definitions.length - 1;
    const cents = isLast ? total - allocated : Math.round((total * weights[index]) / 100);
    allocated += cents;
    return { name, description, amount: (cents / 100).toFixed(2) };
  });
}

/**
 * The single canonical plan catalogue. Public pricing, the super-admin
 * provisioning wizard and billing all read these values, mirroring Zyraos'
 * single commercial source instead of three hardcoded copies.
 */
export type JoanPlanDefinition = {
  name: string;
  code: string;
  description: string;
  monthlyPrice: string;
  yearlyPrice: string;
  staffLimit: number;
  clientLimit: number;
  storageGb: number;
  supportLevel: string;
  sortOrder: number;
  features: string[];
  modules: string[];
  setupAmount: string;
  perpetualAmount: string;
  maintenancePercent: string;
  badge?: string;
  featured?: boolean;
};

export const JOAN_PLAN_CATALOG: JoanPlanDefinition[] = [
  {
    name: "Starter Clinic",
    code: "starter_clinic",
    description: "For small clinics starting with core appointment and patient workflows.",
    monthlyPrice: "99.00",
    yearlyPrice: "990.00",
    staffLimit: 8,
    clientLimit: 500,
    storageGb: 25,
    supportLevel: "standard",
    sortOrder: 1,
    features: ["Patient registry", "Appointments", "Basic billing", "Email support"],
    modules: ["appointments", "patients", "billing"],
    setupAmount: "1500.00",
    perpetualAmount: "3900.00",
    maintenancePercent: "18",
  },
  {
    name: "Growth Practice",
    code: "growth_practice",
    description: "For growing hospitals needing pharmacy, lab, and finance workflows.",
    monthlyPrice: "249.00",
    yearlyPrice: "2490.00",
    staffLimit: 35,
    clientLimit: 2500,
    storageGb: 100,
    supportLevel: "priority",
    sortOrder: 2,
    features: ["Pharmacy", "Laboratory", "Insurance claims", "Role permissions"],
    modules: ["appointments", "patients", "billing", "pharmacy", "laboratory", "insurance"],
    setupAmount: "4000.00",
    perpetualAmount: "9900.00",
    maintenancePercent: "18",
    badge: "Most popular",
    featured: true,
  },
  {
    name: "Regional Hospital",
    code: "regional_hospital",
    description: "For multi-department hospitals with advanced operational analytics.",
    monthlyPrice: "599.00",
    yearlyPrice: "5990.00",
    staffLimit: 120,
    clientLimit: 10000,
    storageGb: 500,
    supportLevel: "priority",
    sortOrder: 3,
    features: ["Department analytics", "Advanced audit logs", "Broadcasts", "Integrations"],
    modules: ["appointments", "patients", "billing", "pharmacy", "laboratory", "analytics", "broadcasts"],
    setupAmount: "7500.00",
    perpetualAmount: "23900.00",
    maintenancePercent: "18",
  },
  {
    name: "Enterprise Network",
    code: "enterprise_network",
    description: "For large hospital groups with high staff volume and deep compliance needs.",
    monthlyPrice: "1299.00",
    yearlyPrice: "12990.00",
    staffLimit: 400,
    clientLimit: 50000,
    storageGb: 2000,
    supportLevel: "enterprise",
    sortOrder: 4,
    features: ["Unlimited departments", "Compliance exports", "Dedicated support", "Custom integrations"],
    modules: ["appointments", "patients", "billing", "pharmacy", "laboratory", "analytics", "compliance", "integrations"],
    setupAmount: "10000.00",
    perpetualAmount: "51900.00",
    maintenancePercent: "18",
  },
  {
    name: "Teaching Hospital",
    code: "teaching_hospital",
    description: "For hospitals with training workflows, research reporting, and expanded analytics.",
    monthlyPrice: "1799.00",
    yearlyPrice: "17990.00",
    staffLimit: 650,
    clientLimit: 80000,
    storageGb: 3500,
    supportLevel: "enterprise",
    sortOrder: 5,
    features: ["Research reports", "Training departments", "Advanced scheduling", "Dedicated onboarding"],
    modules: ["appointments", "patients", "billing", "pharmacy", "laboratory", "analytics", "reports", "compliance"],
    setupAmount: "12000.00",
    perpetualAmount: "32900.00",
    maintenancePercent: "18",
  },
  {
    name: "National Health System",
    code: "national_health_system",
    description: "For national-scale deployments requiring maximum limits and white-glove support.",
    monthlyPrice: "3499.00",
    yearlyPrice: "34990.00",
    staffLimit: 1500,
    clientLimit: 250000,
    storageGb: 10000,
    supportLevel: "white-glove",
    sortOrder: 6,
    features: ["National scale limits", "White-glove support", "Custom SLA", "Strategic reporting"],
    modules: ["appointments", "patients", "billing", "pharmacy", "laboratory", "analytics", "reports", "compliance", "integrations", "workflow"],
    setupAmount: "25000.00",
    perpetualAmount: "139900.00",
    maintenancePercent: "18",
    badge: "National scale",
  },
];

export const JOAN_COMMERCIAL_CATALOG: Record<
  string,
  { setupAmount: string; perpetualAmount: string; maintenancePercent: string }
> = Object.fromEntries(
  JOAN_PLAN_CATALOG.map((plan) => [
    plan.code,
    {
      setupAmount: plan.setupAmount,
      perpetualAmount: plan.perpetualAmount,
      maintenancePercent: plan.maintenancePercent,
    },
  ]),
);

export function commercialValuesForPlan(code: string) {
  return (
    JOAN_COMMERCIAL_CATALOG[code] || {
      setupAmount: JOAN_PLAN_CATALOG[0].setupAmount,
      perpetualAmount: JOAN_PLAN_CATALOG[0].perpetualAmount,
      maintenancePercent: JOAN_PLAN_CATALOG[0].maintenancePercent,
    }
  );
}
