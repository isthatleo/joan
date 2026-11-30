/**
 * Zyraos-style transactional templates, adapted to Joan.
 *
 * The visual system, section order and plain-text structure match the source
 * renderer exactly. Source auth semantics are replaced with hospital/workspace
 * semantics and no credential, PHI or patient fields are accepted.
 */

import { setupPhaseBreakdown } from "@/lib/provisioning-pricing";

import { composeMessage } from "./layout";
import {
  amountSummary,
  bulletList,
  callout,
  dataTable,
  definitionList,
  escapeHtml,
  formatDate,
  formatMoney,
  formatTimestamp,
  humanList,
  section,
  signOff,
  statGrid,
  stepList,
  type EmailField,
  type EmailStat,
} from "./components";
import {
  emailBaseUrl,
  portalRootUrl,
  resolveEmailContext,
  tenantAppUrl,
  type EmailContext,
  type ResolveEmailContextInput,
} from "./context";
import { txt } from "./text";
import type { EmailCategory } from "./theme";

export type RichEmailData = Record<string, any>;

export type RichEmail = {
  subject: string;
  html: string;
  text: string;
  reason: string;
};

type Phase = { item: string; amount: string; description?: string | null };

type Subscription = {
  planName: string;
  cadence: string;
  amount: string;
  currency: string;
  periodLabel: string | null;
  cadenceLabel: string;
  autoRenews: boolean;
  invoiceNumber: string;
  dueDate: string;
  periodEnd: string;
  nextInvoice: string;
  maintenancePercent: string;
  maintenanceAmount: string;
  benefits: string[];
  clientLimit: string;
  staffLimit: string;
};

type Contract = {
  number: string;
  status: string;
  signatoryName: string;
  signatoryEmail: string;
  signUrl: string;
};

type Normalized = {
  workspaceName: string;
  workspaceSlug: string;
  workspaceType: string;
  address: string;
  phone: string;
  website: string;
  logoUrl: string;
  administratorName: string;
  administratorEmail: string;
  portalUrl: string;
  planName: string;
  goLiveAt: string;
  enabledModules: string[];
  departments: string[];
  benefits: string[];
  databaseMode: string;
  databaseProvider: string;
  provisioningId: string;
  additionalRecipients: Array<{ name: string; email: string; role: string }>;
  currency: string;
  setupAmount: string;
  setupInvoiceNumber: string;
  setupDueDate: string;
  setupPhases: Phase[];
  setupCurrency: string;
  paymentTerms: string;
  subscription: Subscription | null;
  agreementNumber: string;
  contract: Contract;
  onboardingImpacts: string[];
  cancellationHeadline: string;
  cancellationRequirements: string[];
  cancellationEffects: string[];
  supportEmail: string;
};

function str(value: unknown): string {
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(str).filter(Boolean).join(", ");
  if (typeof value === "object") return "";
  return String(value).trim();
}

function num(value: unknown): number {
  const parsed = Number(String(value ?? "").replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

function bool(value: unknown, fallback = true): boolean {
  if (value == null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  return !["false", "0", "no", "off"].includes(str(value).toLowerCase());
}

function asObject(value: unknown): RichEmailData {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as RichEmailData) : {};
}

function asList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(str).filter(Boolean);
  const text = str(value);
  return text
    ? text
        .split(/[,\n]/)
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
}

function asPhases(value: unknown): Phase[] {
  let source = value;
  if (typeof source === "string" && source.trim().startsWith("[")) {
    try {
      source = JSON.parse(source);
    } catch {
      source = [];
    }
  }
  if (!Array.isArray(source)) return [];
  return source
    .map((entry) => {
      if (typeof entry === "string") return { item: entry, amount: "", description: null };
      const row = asObject(entry);
      return {
        item: str(row.item || row.name || row.description),
        amount: str(row.amount),
        description: str(row.description) || null,
      };
    })
    .filter((phase) => phase.item || phase.amount);
}

function asPeople(value: unknown): Array<{ name: string; email: string; role: string }> {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry) => {
      const row = asObject(entry);
      return {
        name: str(row.name),
        email: str(row.email),
        role: str(row.role),
      };
    })
    .filter((person) => person.name || person.email);
}

function currencyCode(value: unknown, fallback = "USD"): string {
  const code = str(value).toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : fallback;
}

function money(value: unknown, code = "USD"): string {
  const amount = num(value);
  const valid = Number.isFinite(amount) && str(value) !== "" ? amount : 0;
  return formatMoney(valid, code, "en-US");
}

function intervalLabel(value: unknown): string {
  const interval = str(value).toLowerCase();
  if (interval === "annual") return "Annual";
  if (interval === "perpetual") return "Perpetual licence";
  if (interval === "implementation") return "One-time setup";
  return "Monthly";
}

function periodLabel(value: unknown): string | null {
  const interval = str(value).toLowerCase();
  if (interval === "annual") return "year";
  if (interval === "perpetual") return null;
  return "month";
}

function priceWithCadence(subscription: Subscription): string {
  const base = money(subscription.amount, subscription.currency);
  return subscription.periodLabel ? `${base}/${subscription.periodLabel}` : base;
}

function first(...values: unknown[]): string {
  for (const value of values) {
    const text = str(value);
    if (text) return text;
  }
  return "";
}

function normalize(data: RichEmailData): Normalized {
  const commercial = asObject(data.commercial);
  const onboarding = asObject(commercial.onboarding);
  const sub = asObject(commercial.subscription);
  const contractRaw = asObject(commercial.contract);
  const cancellation = asObject(commercial.cancellation);

  const currency = currencyCode(
    first(data.currency, data.billingCurrency, commercial.currency, onboarding.currency),
  );
  const setupAmount = first(
    data.setupAmount,
    data.onboardingAmount,
    onboarding.amount,
    commercial.onboardingAmount,
  );
  const setupPhases = asPhases(first(data.setupPhases, onboarding.phases) || null);
  const phases = setupPhases.length
    ? setupPhases
    : setupPhaseBreakdown(setupAmount).map((phase) => ({
        item: phase.name,
        amount: phase.amount,
        description: phase.description,
      }));

  const subscriptionAmount = first(
    data.subscriptionAmount,
    sub.amount,
    commercial.subscriptionAmount,
  );
  const hasSubscription = num(subscriptionAmount) > 0 || Object.keys(sub).length > 0;
  const cadence = first(
    data.billingInterval,
    data.subscriptionInterval,
    data.cadence,
    sub.cadence,
  );
  const maintenance = asObject(sub.maintenance || data.maintenance);

  const subscription: Subscription | null = hasSubscription
    ? {
        planName: first(data.planName, sub.planName, "Joan workspace plan"),
        cadence,
        amount: subscriptionAmount || "0",
        currency: currencyCode(first(data.subscriptionCurrency, sub.currency), currency),
        periodLabel: periodLabel(cadence),
        cadenceLabel: intervalLabel(cadence),
        autoRenews: bool(first(data.autoRenews, sub.autoRenews) || true),
        invoiceNumber: first(data.subscriptionInvoiceNumber, sub.invoiceNumber, data.invoiceNumber),
        dueDate: first(data.subscriptionDueDate, sub.dueDate, data.dueDate),
        periodEnd: first(data.subscriptionPeriodEnd, data.periodEndsOn, sub.periodEnd, sub.periodEndsOn),
        nextInvoice: first(data.subscriptionNextInvoice, data.nextInvoiceOn, sub.nextInvoice, sub.nextInvoiceOn),
        maintenancePercent: first(data.maintenancePercent, sub.maintenancePercent, maintenance.percent),
        maintenanceAmount: first(data.maintenanceAmount, maintenance.amount),
        benefits: asList(first(data.planFeatures, data.benefits, sub.benefits, commercial.benefits)),
        clientLimit: first(data.clientLimit, sub.clientLimit, sub.maxClients, data.patientLimit),
        staffLimit: first(data.staffLimit, sub.staffLimit, sub.maxStaff),
      }
    : null;

  return {
    workspaceName: first(data.hospitalName, data.tenantName, data.workspaceName, "your workspace"),
    workspaceSlug: first(data.hospitalSlug, data.slug, data.workspaceSlug, data.tenantSlug),
    workspaceType: first(data.hospitalType, data.workspaceType, data.tenantType),
    address: [first(data.address, commercial.address), first(data.city), first(data.country)]
      .filter(Boolean)
      .join(", "),
    phone: first(data.contactPhone, data.phone, commercial.phone),
    website: first(data.website, commercial.website),
    logoUrl: first(data.logoUrl, commercial.logoUrl),
    administratorName: first(data.administratorName, data.adminName),
    administratorEmail: first(data.administratorEmail, data.adminEmail),
    portalUrl: portalRootUrl(first(data.portalUrl, data.tenantLoginUrl)),
    planName: first(data.planName, sub.planName),
    goLiveAt: first(data.goLiveAt, data.generatedAt),
    enabledModules: asList(first(data.enabledModules, data.modules, commercial.modules)).map(moduleLabel),
    departments: asList(data.departments),
    benefits: asList(first(data.planFeatures, data.benefits, commercial.benefits)),
    databaseMode: first(data.databaseMode, "neon-branch"),
    databaseProvider: first(data.databaseProvider, "Neon"),
    provisioningId: first(data.runId, data.provisioningId, data.provisioningRunId),
    additionalRecipients: asPeople(data.additionalRecipients),
    currency,
    setupAmount,
    setupInvoiceNumber: first(
      data.setupInvoiceNumber,
      data.onboardingInvoiceNumber,
      onboarding.invoiceNumber,
      data.invoiceNumber,
    ),
    setupDueDate: first(data.setupDueDate, data.dueDate, onboarding.dueDate),
    setupPhases: phases,
    setupCurrency: currencyCode(first(data.setupCurrency, onboarding.currency), currency),
    paymentTerms: first(data.paymentTerms, commercial.paymentTerms),
    subscription,
    agreementNumber: first(data.agreementNumber, commercial.agreementNumber),
    contract: {
      number: first(data.contractNumber, contractRaw.number),
      status: first(data.contractStatus, contractRaw.status),
      signatoryName: first(data.signatoryName, contractRaw.signatoryName),
      signatoryEmail: first(data.signatoryEmail, contractRaw.signatoryEmail),
      signUrl: tenantAppUrl(first(data.signUrl, contractRaw.signUrl)),
    },
    onboardingImpacts: asList(
      first(data.onboardingImpacts, commercial.onboardingImpacts, data.onboardingImpact),
    ),
    cancellationHeadline: first(data.cancellationHeadline, cancellation.headline, "Either party may end the service with written notice."),
    cancellationRequirements: asList(
      first(data.cancellationRequirements, cancellation.requirements),
    ),
    cancellationEffects: asList(first(data.cancellationEffects, cancellation.effects)),
    supportEmail: first(data.supportEmail, cancellation.supportEmail, "support@joanhealth.tech"),
  };
}

const MODULE_LABELS: Record<string, string> = {
  appointments: "Appointments & scheduling",
  patients: "Patient registry",
  billing: "Billing & claims",
  pharmacy: "Pharmacy & dispensing",
  laboratory: "Laboratory & results",
  insurance: "Insurance claims",
  analytics: "Department analytics",
  broadcasts: "Workspace broadcasts",
  compliance: "Compliance exports",
  integrations: "Integrations",
  reports: "Reports",
  workflow: "Workflow automation",
};

function moduleLabel(key: string): string {
  return (
    MODULE_LABELS[key] ||
    String(key)
      .replace(/[_-]+/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase())
  );
}

function categoryForEvent(event: string): EmailCategory {
  if (event === "tenant.provisioning.report") return "provisioning";
  if (event === "platform.provisioning.ready") return "provisioning_copy";
  if (event.includes("invoice") || event.includes("payment")) return "subscription_invoice";
  if (event.includes("password") || event.includes("two_factor") || event.includes("security")) return "access_reset";
  if (event.includes("access") || event.includes("user") || event.includes("role")) return "access_granted";
  if (event.includes("appointment") || event.includes("checkin") || event.includes("queue")) return "health_guardian";
  if (event.includes("broadcast") || event.includes("feedback")) return "broadcast_admin";
  if (event.includes("plan") || event.includes("report") || event.includes("alert")) return "nightly_digest";
  return "access_granted";
}

function contextFor(input: {
  event: string;
  data: RichEmailData;
  recipientName: string;
  tenantName?: string;
  slug?: string;
}): { ctx: EmailContext; data: Normalized } {
  const data = normalize(input.data);
  const seed = first(input.data.invoiceNumber, input.data.runId, input.data.reference, data.setupInvoiceNumber);
  const portal = data.portalUrl || `https://${data.workspaceSlug}.joanhealth.tech`;
  const inputCtx: ResolveEmailContextInput = {
    category: categoryForEvent(input.event),
    baseUrl: first(input.data.baseUrl, input.data.appUrl) || emailBaseUrl(),
    portalUrl: portal,
    referenceSeed: `${input.event}:${data.workspaceSlug}:${seed}`,
  };
  if (data.workspaceName || data.workspaceSlug) {
    inputCtx.tenant = {
      slug: data.workspaceSlug,
      name: input.tenantName || data.workspaceName,
      logoUrl: data.logoUrl,
      address: data.address,
      phone: data.phone,
      email: data.administratorEmail,
      website: data.website,
      workspaceType: data.workspaceType,
    };
  }
  return { ctx: resolveEmailContext(inputCtx), data };
}

function renewalSentence(data: Normalized): string {
  const subscription = data.subscription;
  if (!subscription) {
    return "There is no subscription on this invoice, so there is no renewal date to miss.";
  }
  if (subscription.cadence === "perpetual") {
    const maintenance = subscription.maintenancePercent
      ? ` Annual maintenance of ${subscription.maintenancePercent}% of the licence value applies from year two and is billed separately.`
      : "";
    return `This is a one-time licence, not a subscription: it does not renew and there is no renewal date to miss.${maintenance}`;
  }
  if (!subscription.autoRenews) return "This period does not renew automatically.";
  return `This ${subscription.cadenceLabel.toLowerCase()} subscription renews automatically until cancelled — see the cancellation terms below.`;
}

function billingMechanics(data: Normalized): string[] {
  const subscription = data.subscription;
  if (!subscription) {
    return [
      "No access plan is in place, so nothing renews and nothing is charged again.",
      "To keep using the platform after go-live, an access plan (monthly, annual or perpetual) has to be selected and will be invoiced separately.",
      "The onboarding fee you have been invoiced covers work already delivered; it does not include ongoing access.",
    ];
  }
  if (subscription.cadence === "perpetual") {
    return [
      "This is a one-time licence payment. It does not renew and there is no renewal date to miss.",
      subscription.maintenancePercent
        ? `Annual maintenance at ${subscription.maintenancePercent}% of the licence value is billed separately, and can be ended on its own without affecting your right to use the platform.`
        : "No recurring maintenance is attached to this licence.",
      "Hosting, updates, backups and support are provided under a separate support agreement.",
    ];
  }
  const period = subscription.periodLabel || (subscription.cadence === "annual" ? "year" : "month");
  if (!subscription.autoRenews) {
    return [
      `This period runs to ${subscription.periodEnd || "the end of the paid period"} and does not renew automatically.`,
      "Access continues to the end of the paid period, then pauses until the plan is renewed.",
      "Renew whenever you are ready — there is no minimum term and no penalty for renewing later.",
    ];
  }
  return [
    `Each ${period} is invoiced in advance.`,
    subscription.nextInvoice
      ? `Your next invoice is expected on ${subscription.nextInvoice}.`
      : "Your next invoice will be raised on the anniversary of this one.",
    "You can change cadence or cancel at any time; the cancellation terms below set out the notice and what happens at the end.",
  ];
}

function cancellationSection(ctx: EmailContext, data: Normalized, title?: string): string {
  return section({
    ctx,
    title: title || data.cancellationHeadline,
    body:
      callout(ctx, {
        tone: "neutral",
        title: data.cancellationHeadline,
        items: data.cancellationRequirements,
      }) +
      (data.cancellationEffects.length ? bulletList(data.cancellationEffects, { muted: true }) : "") +
      `<p class="em-ink-muted" style="margin:10px 0 0;font-size:13px;line-height:1.6;color:#64748b;">Cancellation requests: <strong>${escapeHtml(data.supportEmail)}</strong></p>`,
  });
}

// ---------------------------------------------------------------------------
// 1. Detailed provisioning report
// ---------------------------------------------------------------------------

function reportFields(data: Normalized, ctx: EmailContext): EmailField[] {
  const signInUrl = `${data.portalUrl || ctx.tenant?.portalUrl || ctx.origin.portal}/login`;
  const fields: EmailField[] = [
    { label: "Workspace", value: data.workspaceName },
    { label: "Sign-in address", value: signInUrl, mono: true },
  ];
  if (data.workspaceType) fields.push({ label: "Workspace type", value: data.workspaceType.replace(/_/g, " ") });
  if (data.planName) fields.push({ label: "Edition", value: data.planName });
  fields.push({
    label: "Primary administrator",
    value: `${data.administratorName} (${data.administratorEmail})`,
  });
  if (data.goLiveAt) fields.push({ label: "Live since", value: formatDate(data.goLiveAt) });
  if (data.address) fields.push({ label: "Workspace address", value: data.address });
  if (data.phone) fields.push({ label: "Workspace phone", value: data.phone });
  if (data.website) fields.push({ label: "Website", value: data.website });
  if (data.departments.length) fields.push({ label: "Departments", value: data.departments.join(", ") });
  return fields;
}

function reportStats(data: Normalized): EmailStat[] {
  const subscription = data.subscription;
  const stats: EmailStat[] = [
    {
      label: "Onboarding & setup",
      value: money(data.setupAmount, data.currency),
      detail: data.setupInvoiceNumber
        ? `Invoice ${data.setupInvoiceNumber}`
        : "One-time implementation fee",
      emphasis: true,
    },
    subscription
      ? {
          label: subscription.cadenceLabel,
          value: priceWithCadence(subscription),
          detail: subscription.autoRenews
            ? "Renews automatically"
            : subscription.cadence === "perpetual"
              ? "One-time, no renewal"
              : "No auto-renewal",
        }
      : {
          label: "Subscription",
          value: "None",
          detail: "Onboarding only. You can subscribe later.",
          tone: "neutral",
        },
    {
      label: "Amount due",
      value: data.setupDueDate ? formatDate(data.setupDueDate) : "On issue",
      detail: data.paymentTerms || `${money(data.setupAmount, data.currency)} in ${data.currency}`,
    },
  ];
  return stats;
}

function onboardingBreakdown(ctx: EmailContext, data: Normalized): string {
  const table = dataTable(ctx, {
    columns: [
      { key: "item", label: "Implementation activity" },
      { key: "amount", label: "Amount", align: "right", mono: true },
    ],
    rows: data.setupPhases.map((phase) => ({
      item: phase.description ? `${phase.item} — ${phase.description}` : phase.item,
      amount: money(phase.amount, data.setupCurrency),
    })),
    footer: [
      {
        label: "Onboarding total",
        value: money(data.setupAmount, data.setupCurrency),
        emphasis: true,
      },
    ],
    tone: ctx.tone,
  });

  return section({
    ctx,
    title: "Onboarding & implementation breakdown",
    body:
      table +
      (data.setupDueDate
        ? callout(ctx, {
            tone: "info",
            compact: true,
            text: `Invoiced as ${data.setupInvoiceNumber || "the onboarding invoice"} and due ${formatDate(data.setupDueDate)}.${data.paymentTerms ? ` ${data.paymentTerms}.` : ""}`,
          })
        : ""),
  });
}

function invoiceTable(ctx: EmailContext, data: Normalized): string {
  const rows: Array<Record<string, string>> = [];
  if (data.setupInvoiceNumber) {
    rows.push({
      invoice: data.setupInvoiceNumber,
      description: "Onboarding & setup (one-time)",
      amount: money(data.setupAmount, data.currency),
      due: data.setupDueDate ? formatDate(data.setupDueDate) : "—",
    });
  }
  if (data.subscription?.invoiceNumber) {
    const subscription = data.subscription;
    rows.push({
      invoice: subscription.invoiceNumber,
      description: `${subscription.cadenceLabel}${subscription.periodLabel ? ` (per ${subscription.periodLabel})` : " (one-time)"}`,
      amount: money(subscription.amount, subscription.currency),
      due: subscription.dueDate ? formatDate(subscription.dueDate) : "—",
    });
  }
  if (!rows.length) return "";

  return section({
    ctx,
    title: "Invoices raised",
    body:
      dataTable(ctx, {
        columns: [
          { key: "invoice", label: "Invoice", mono: true },
          { key: "description", label: "Description" },
          { key: "amount", label: "Amount", align: "right", mono: true },
          { key: "due", label: "Due", align: "right" },
        ],
        rows,
        tone: ctx.tone,
      }) +
      callout(ctx, {
        tone: "info",
        compact: true,
        text: `All amounts are in ${data.currency}, the workspace billing currency. No currency conversion was applied. Invoices are also available in your portal.`,
      }),
  });
}

function agreementSection(ctx: EmailContext, data: Normalized): string {
  const { contract } = data;
  if (!data.agreementNumber && !contract.number) return "";

  const fields: EmailField[] = [];
  if (data.agreementNumber) fields.push({ label: "Agreement number", value: data.agreementNumber, mono: true });
  if (contract.number) fields.push({ label: "Contract number", value: contract.number, mono: true });
  if (contract.status) fields.push({ label: "Contract status", value: contract.status.replace(/_/g, " ") });
  if (contract.signatoryName) {
    fields.push({
      label: "Authorised signatory",
      value: contract.signatoryEmail
        ? `${contract.signatoryName} (${contract.signatoryEmail})`
        : contract.signatoryName,
    });
  }

  // A signing link is only rendered when a real, time-limited URL is supplied.
  // Never fabricate one from an invoice or workspace URL.
  const signatureNote = contract.signUrl
    ? callout(ctx, {
        tone: "warning",
        title: "Signature required",
        text: `The contract is awaiting ${contract.signatoryName || "your"} signature. It is not valid until every signatory has signed, and the agreement terms above are the ones that apply from then.`,
        items: [`Review and sign the contract: ${contract.signUrl}`],
      })
    : contract.number
      ? callout(ctx, {
          tone: "info",
          title: "How signing works",
          text: `${contract.signatoryName || "Your authorised representative"}${contract.signatoryEmail ? ` (${contract.signatoryEmail})` : ""} has been recorded as the signatory for this contract. A secure signing link is emailed to each signatory when the contract is issued for signature; it is single-use, time-limited, and a fresh link is issued if one expires. Signing can also be started from your portal at any time.`,
        })
      : "";

  return section({
    ctx,
    title: "Agreement & contract",
    body: definitionList(ctx, fields) + signatureNote,
  });
}

function subscriptionSection(ctx: EmailContext, data: Normalized): string {
  const subscription = data.subscription;
  if (!subscription) return "";

  const fields: EmailField[] = [
    { label: "Licence", value: subscription.planName },
    { label: "Billing cycle", value: subscription.cadenceLabel },
    { label: "Price", value: priceWithCadence(subscription) },
    { label: "Renewal", value: subscription.autoRenews ? "Renews automatically" : "Does not auto-renew" },
  ];
  if (subscription.clientLimit) fields.push({ label: "Patient limit", value: subscription.clientLimit });
  if (subscription.staffLimit) fields.push({ label: "Staff limit", value: subscription.staffLimit });
  if (subscription.maintenancePercent) {
    fields.push({
      label: "Annual maintenance",
      value: `${subscription.maintenancePercent}% of licence value${
        subscription.maintenanceAmount
          ? ` (${money(subscription.maintenanceAmount, subscription.currency)}/year)`
          : ""
      }`,
    });
  }

  return section({
    ctx,
    title: "Your subscription",
    body:
      definitionList(ctx, fields) +
      (subscription.benefits.length
        ? callout(ctx, { tone: "info", title: "Included with this licence", items: subscription.benefits })
        : ""),
  });
}

function provisioningReport(input: {
  event: string;
  recipientName: string;
  ctx: EmailContext;
  data: Normalized;
}): RichEmail {
  const { ctx, data } = input;
  const administrator = data.administratorName || input.recipientName;
  const portal = `${data.portalUrl || ctx.tenant?.portalUrl || ctx.origin.portal}/login`;

  const body: string[] = [
    section({
      ctx,
      title: "Your workspace at a glance",
      body: definitionList(ctx, reportFields(data, ctx)),
    }),
  ];

  if (data.benefits.length) {
    body.push(
      section({
        ctx,
        title: "What is included in your edition",
        body: bulletList(data.benefits),
      }),
    );
  }

  if (data.enabledModules.length) {
    body.push(
      callout(ctx, {
        tone: "success",
        title: "Clinical modules switched on for you",
        items: data.enabledModules,
      }),
    );
  }

  body.push(onboardingBreakdown(ctx, data));
  const invoices = invoiceTable(ctx, data);
  if (invoices) body.push(invoices);
  if (data.subscription) body.push(subscriptionSection(ctx, data));

  const agreement = agreementSection(ctx, data);
  if (agreement) body.push(agreement);

  if (data.onboardingImpacts.length) {
    body.push(
      section({
        ctx,
        title: "What happens during onboarding",
        body: bulletList(data.onboardingImpacts, { muted: true }),
      }),
    );
  }

  body.push(cancellationSection(ctx, data));

  if (data.additionalRecipients.length) {
    body.push(
      section({
        ctx,
        title: "Also provisioned",
        body: definitionList(
          ctx,
          data.additionalRecipients.map((person) => ({
            label: person.name,
            value: `${person.role} — ${person.email}`,
          })),
        ),
      }),
    );
  }

  body.push(
    section({
      ctx,
      title: "What to do next",
      body: stepList([
        `Open the workspace at ${portal} using the access details shared separately.`,
        "Complete your hospital profile and confirm your team structure.",
        "Review the invoices above and arrange payment before the due date.",
        "Check the enabled modules and tell us if a workflow your hospital needs is missing.",
        data.agreementNumber || data.contract.number
          ? "Review your agreement in the portal and settle the onboarding invoice."
          : "Review your Joan service agreement in the billing area and settle the onboarding invoice.",
      ]),
    }),
  );

  const preheader = data.subscription
    ? `${data.workspaceName} is live. Onboarding ${money(data.setupAmount, data.currency)} plus ${priceWithCadence(data.subscription)}. Invoices, agreement and contract inside.`
    : `${data.workspaceName} is live. Onboarding ${money(data.setupAmount, data.currency)}, invoiced and due ${data.setupDueDate ? formatDate(data.setupDueDate) : "on issue"}.`;

  const html = composeMessage({
    ctx,
    preheader,
    title: `${data.workspaceName} is live`,
    subtitle:
      "Your Joan hospital workspace has been provisioned. Everything agreed, built and invoiced is summarised below.",
    lead: `${administrator}, your workspace is provisioned and ready. This message is your record of what was built, what it costs, and which documents now govern it.`,
    reason: `You were named as the primary administrator when the ${data.workspaceName} workspace was created, so this is your provisioning record.`,
    footerNote:
      "This message contains no login credentials. If you were not expecting it, contact support@joanhealth.tech.",
    metadata: [
      { label: "Portal", value: portal, mono: true },
      ...(data.agreementNumber
        ? [{ label: "Agreement", value: data.agreementNumber, mono: true }]
        : []),
      ...(data.contract.number ? [{ label: "Contract", value: data.contract.number, mono: true }] : []),
    ],
    body: [statGrid(ctx, reportStats(data)), ...body],
  });

  const textLines: string[] = [
    `${data.workspaceName} is live on Joan.`,
    "",
    "Your workspace",
    ...reportFields(data, ctx).map((field) => `${field.label}: ${field.value}`),
  ];
  if (data.enabledModules.length) {
    textLines.push("", "Modules enabled", ...data.enabledModules.map((module) => `- ${module}`));
  }
  if (data.benefits.length) {
    textLines.push("", "What is included", ...data.benefits.map((benefit) => `- ${benefit}`));
  }
  textLines.push(
    "",
    "Onboarding & setup",
    `Total:    ${money(data.setupAmount, data.currency)}`,
    ...data.setupPhases.map(
      (phase) => `  - ${phase.item}: ${money(phase.amount, data.setupCurrency)}`,
    ),
  );
  if (data.setupInvoiceNumber) {
    textLines.push(
      `Invoice:  ${data.setupInvoiceNumber}`,
      `Due:      ${data.setupDueDate ? formatDate(data.setupDueDate) : "on issue"}`,
    );
  }
  if (data.subscription) {
    const subscription = data.subscription;
    textLines.push(
      "",
      "Subscription",
      `Licence:  ${subscription.planName}`,
      `Cycle:    ${subscription.cadenceLabel}`,
      `Price:    ${priceWithCadence(subscription)}`,
      `Renewal:  ${subscription.autoRenews ? "automatic" : "no auto-renewal"}`,
      ...(subscription.clientLimit || subscription.staffLimit
        ? [
            `Limits:   ${[
              subscription.clientLimit ? `${subscription.clientLimit} patients` : "",
              subscription.staffLimit ? `${subscription.staffLimit} staff` : "",
            ]
              .filter(Boolean)
              .join(", ")}`,
          ]
        : []),
      ...(subscription.invoiceNumber
        ? [
            `Invoice:  ${subscription.invoiceNumber}`,
            `Due:      ${subscription.dueDate ? formatDate(subscription.dueDate) : "on issue"}`,
          ]
        : []),
      "",
      renewalSentence(data),
    );
    if (subscription.benefits.length) {
      textLines.push(
        "",
        "Included with this licence",
        ...subscription.benefits.map((benefit) => `- ${benefit}`),
      );
    }
  } else {
    textLines.push(
      "",
      "Subscription",
      "None. This is an onboarding-only provision; you can subscribe later.",
    );
  }
  if (data.agreementNumber || data.contract.number) {
    textLines.push(
      "",
      "Agreement & contract",
      ...(data.agreementNumber ? [`Agreement: ${data.agreementNumber}`] : []),
      ...(data.contract.number ? [`Contract:  ${data.contract.number}`] : []),
      ...(data.contract.status ? [`Status:    ${data.contract.status.replace(/_/g, " ")}`] : []),
      ...(data.contract.signatoryName
        ? [
            `Signatory: ${data.contract.signatoryName}${data.contract.signatoryEmail ? ` <${data.contract.signatoryEmail}>` : ""}`,
          ]
        : []),
      ...(data.contract.signUrl ? [`Sign at:   ${data.contract.signUrl}`] : []),
    );
  }
  if (data.onboardingImpacts.length) {
    textLines.push(
      "",
      "What happens during onboarding",
      ...data.onboardingImpacts.map((impact) => `- ${impact}`),
    );
  }
  textLines.push("", "Cancellation terms", data.cancellationHeadline);
  for (const requirement of data.cancellationRequirements) textLines.push(`- ${requirement}`);
  if (data.additionalRecipients.length) {
    textLines.push(
      "",
      "Also provisioned",
      ...data.additionalRecipients.map(
        (person) => `- ${person.name}: ${person.role} — ${person.email}`,
      ),
    );
  }
  textLines.push(
    "",
    "What to do next",
    `1. Open ${portal} using the access details shared separately.`,
    "2. Complete your hospital profile and confirm your team structure.",
    "3. Review the invoices above and arrange payment before the due date.",
    "",
    "Need help?",
    `Reply to this message or contact ${ctx.platform.email}.`,
    `Reference ${ctx.system.messageReference}.`,
  );

  return {
    subject: `${data.workspaceName} is live on Joan — your provisioning summary`,
    html,
    text: txt().paragraph(textLines.join("\n")).build(),
    reason: `You were named as the primary administrator when the ${data.workspaceName} workspace was created.`,
  };
}

// ---------------------------------------------------------------------------
// 2. Internal support copy
// ---------------------------------------------------------------------------

function provisioningCopy(input: {
  ctx: EmailContext;
  data: Normalized;
}): RichEmail {
  const { ctx, data } = input;
  const fields: EmailField[] = [
    { label: "Workspace", value: data.workspaceName },
    { label: "Tenant slug", value: data.workspaceSlug, mono: true },
    { label: "Portal", value: data.portalUrl || ctx.tenant?.portalUrl || "", mono: true },
    { label: "Workspace type", value: data.workspaceType || "unspecified" },
    { label: "Edition", value: data.planName || "unspecified" },
    {
      label: "Primary administrator",
      value: `${data.administratorName} — ${data.administratorEmail}`,
    },
    {
      label: "Modules enabled",
      value: humanList(data.enabledModules) || "core",
    },
    {
      label: "Database",
      value: humanList([data.databaseMode, data.databaseProvider].filter(Boolean)) || "unspecified",
    },
    { label: "Billing currency", value: data.currency },
    { label: "Onboarding fee", value: money(data.setupAmount, data.currency) },
    {
      label: "Onboarding invoice",
      value: data.setupInvoiceNumber || "none",
      mono: true,
    },
    {
      label: "Subscription",
      value: data.subscription
        ? `${priceWithCadence(data.subscription)} ${data.subscription.cadence} (${data.subscription.invoiceNumber || "no invoice"})`
        : "none (onboarding only)",
    },
  ];
  if (data.agreementNumber) {
    fields.push({ label: "Agreement", value: data.agreementNumber, mono: true });
  }
  if (data.contract.number) {
    fields.push({ label: "Contract", value: data.contract.number, mono: true });
  }
  if (data.contract.status) {
    fields.push({ label: "Contract status", value: data.contract.status });
  }
  if (data.provisioningId) {
    fields.push({ label: "Provisioning id", value: data.provisioningId, mono: true });
  }
  if (data.additionalRecipients.length) {
    fields.push({
      label: "Additional accounts",
      value: humanList(data.additionalRecipients.map((person) => `${person.name} (${person.role})`)),
    });
  }

  const html = composeMessage({
    ctx,
    preheader: `Provisioning completed for ${data.workspaceName} (${data.workspaceSlug}).`,
    title: "Workspace provisioned",
    subtitle: `${data.workspaceName} — ${data.workspaceSlug}`,
    lead: "A new hospital workspace was provisioned on the platform. Details below are for support traceability.",
    reason: "You receive a copy of every workspace provisioning event as part of platform support.",
    footerNote: "Clinical records are never copied into platform provisioning mail.",
    metadata: [{ label: "Recorded", value: formatTimestamp(ctx.system.generatedAt), mono: true }],
    body: [
      section({ ctx, title: "Provisioning record", body: definitionList(ctx, fields) }),
      callout(ctx, {
        tone: data.enabledModules.length ? "success" : "warning",
        title: "Module state",
        text: data.enabledModules.length
          ? `${data.enabledModules.length} module(s) enabled at provisioning.`
          : "No optional modules were enabled. The tenant runs on core features only until modules are switched on.",
        compact: true,
      }),
    ],
  });

  const text = txt()
    .paragraph("Provisioning completed.")
    .fields([
      ["Workspace", data.workspaceName],
      ["Slug", data.workspaceSlug],
      ["Workspace type", data.workspaceType || "unspecified"],
      ["Edition", data.planName || "unspecified"],
      ["Administrator", `${data.administratorName} <${data.administratorEmail}>`],
      ["Portal", data.portalUrl || ctx.tenant?.portalUrl || ""],
      ["Provisioning id", data.provisioningId],
      ["Modules", humanList(data.enabledModules) || "core"],
      ["Database", humanList([data.databaseMode, data.databaseProvider].filter(Boolean))],
      ["Currency", data.currency],
      ["Onboarding", `${money(data.setupAmount, data.currency)} (${data.setupInvoiceNumber || "no invoice"})`],
      [
        "Subscription",
        data.subscription
          ? `${priceWithCadence(data.subscription)} ${data.subscription.cadence} (${data.subscription.invoiceNumber || "no invoice"})`
          : "none (onboarding only)",
      ],
      ["Agreement", data.agreementNumber || "unspecified"],
      ["Contract", data.contract.number || "unspecified"],
      ["Completed", formatTimestamp(ctx.system.generatedAt)],
    ])
    .note(`Message reference ${ctx.system.messageReference}.`)
    .build();

  return {
    subject: `[Provisioned] ${data.workspaceName}`,
    html,
    text,
    reason: "Platform support receives a copy of every workspace provisioning event.",
  };
}

// ---------------------------------------------------------------------------
// 3. Standalone invoice statement
// ---------------------------------------------------------------------------

function subscriptionTermsFields(data: Normalized): EmailField[] {
  const subscription = data.subscription;
  if (!subscription) return [];
  const fields: EmailField[] = [
    { label: "Licence", value: subscription.planName },
    { label: "Billing cycle", value: subscription.cadenceLabel },
    {
      label: "Price",
      value: `${money(subscription.amount, subscription.currency)}${subscription.periodLabel ? ` per ${subscription.periodLabel}` : ""}`,
    },
    { label: "First invoice", value: subscription.invoiceNumber, mono: true },
    { label: "Payment due", value: subscription.dueDate || "On issue" },
  ];
  if (subscription.periodEnd) fields.push({ label: "Current period ends", value: formatDate(subscription.periodEnd) });
  if (subscription.nextInvoice) {
    fields.push({ label: "Next invoice expected", value: formatDate(subscription.nextInvoice) });
  }
  if (subscription.clientLimit) fields.push({ label: "Patient limit", value: subscription.clientLimit });
  if (subscription.staffLimit) fields.push({ label: "Staff limit", value: subscription.staffLimit });
  if (subscription.maintenancePercent) {
    fields.push({
      label: "Annual maintenance",
      value: `${subscription.maintenancePercent}% of licence value${
        subscription.maintenanceAmount
          ? ` (${money(subscription.maintenanceAmount, subscription.currency)} per year)`
          : ""
      }`,
    });
  }
  if (subscription.cadence !== "perpetual") {
    fields.push({
      label: "Auto-renewal",
      value: subscription.autoRenews
        ? "On — renews until cancelled"
        : "Off — ends at the period end unless renewed",
    });
  }
  return fields;
}

function invoiceStatement(input: {
  recipientName: string;
  ctx: EmailContext;
  data: Normalized;
}): RichEmail {
  const { ctx, data } = input;
  const subscription = data.subscription;
  const recipient = data.administratorName || input.recipientName;
  const total = num(data.setupAmount) + (subscription ? num(subscription.amount) : 0);
  const portal = data.portalUrl || ctx.tenant?.portalUrl || ctx.origin.portal;

  const stats: EmailStat[] = subscription
    ? [
        {
          label: "Onboarding",
          value: money(data.setupAmount, data.currency),
          detail: `Due ${data.setupDueDate ? formatDate(data.setupDueDate) : "on issue"}`,
        },
        {
          label: subscription.planName,
          value: money(subscription.amount, subscription.currency),
          detail: subscription.cadenceLabel,
        },
        {
          label: "Total due",
          value: money(total, data.currency),
          detail: `In ${data.currency}`,
          emphasis: true,
          tone: "brand",
        },
      ]
    : [
        {
          label: "Onboarding & Setup",
          value: money(data.setupAmount, data.currency),
          detail: `Due ${data.setupDueDate ? formatDate(data.setupDueDate) : "on issue"}`,
          emphasis: true,
          tone: "brand",
        },
      ];

  const accountFields: EmailField[] = [
    { label: "Workspace", value: data.workspaceName },
    { label: "Currency", value: `All amounts in ${data.currency}` },
    { label: "Onboarding & Setup", value: data.setupInvoiceNumber || "issued separately", mono: true },
    ...(subscription
      ? [{ label: subscription.planName, value: subscription.invoiceNumber || "issued separately", mono: true }]
      : []),
  ];
  if (data.agreementNumber) {
    accountFields.push({ label: "Agreement", value: data.agreementNumber, mono: true });
  }
  if (data.contract.number) {
    accountFields.push({ label: "Contract", value: data.contract.number, mono: true });
  }
  if (subscription?.periodEnd) {
    accountFields.push({ label: "Current period ends", value: formatDate(subscription.periodEnd) });
  }
  if (subscription?.nextInvoice) {
    accountFields.push({ label: "Next invoice expected", value: formatDate(subscription.nextInvoice) });
  }

  const body: string[] = [
    statGrid(ctx, stats),
    section({
      ctx,
      title: "Onboarding & Setup",
      body: `
        <p class="em-ink-strong" style="margin:0 0 10px;font-size:14px;font-weight:700;">${escapeHtml(
          money(data.setupAmount, data.currency),
        )} <span class="em-ink-muted" style="font-weight:500;">due ${escapeHtml(
          data.setupDueDate ? formatDate(data.setupDueDate) : "on issue",
        )}</span></p>
        ${bulletList(
          data.setupPhases.map(
            (phase) => `${phase.item} — ${money(phase.amount, data.setupCurrency)}`,
          ),
        )}
      `.trim(),
    }),
  ];

  if (subscription) {
    body.push(
      section({
        ctx,
        title: `Subscription — ${subscription.planName}`,
        body: `
          <p class="em-ink-strong" style="margin:0 0 8px;font-size:14px;font-weight:700;">${escapeHtml(
            money(subscription.amount, subscription.currency),
          )} <span class="em-ink-muted" style="font-weight:500;">${escapeHtml(
            subscription.cadenceLabel,
          )}</span></p>
          <p class="em-ink-muted" style="margin:0 0 10px;font-size:13px;line-height:1.55;">${escapeHtml(
            renewalSentence(data),
          )}</p>
          ${
            subscription.clientLimit || subscription.staffLimit
              ? `<p class="em-ink-muted" style="margin:0 0 10px;font-size:13px;line-height:1.55;">Covers up to ${escapeHtml(
                  [
                    subscription.clientLimit ? `${subscription.clientLimit} patients` : "",
                    subscription.staffLimit ? `${subscription.staffLimit} staff` : "",
                  ]
                    .filter(Boolean)
                    .join(" and "),
                )}.</p>`
              : ""
          }
        `.trim(),
      }),
    );
    body.push(
      section({
        ctx,
        title: "Your subscription at a glance",
        body: definitionList(ctx, subscriptionTermsFields(data)),
      }),
    );
    body.push(
      section({
        ctx,
        title: "What your subscription gives the workspace",
        body: subscription.benefits.length
          ? dataTable(ctx, {
              columns: [{ key: "benefit", label: "Included with your subscription" }],
              rows: subscription.benefits.map((benefit) => ({ benefit })),
            })
          : `<p class="em-ink-muted" style="margin:0;font-size:13px;line-height:1.55;">The full module list for your plan is in the portal under Settings → Plan.</p>`,
      }),
    );
    body.push(
      section({
        ctx,
        title: "How billing works from here",
        body: stepList(billingMechanics(data)),
      }),
    );
  } else {
    body.push(
      section({
        ctx,
        title: "No subscription on this invoice",
        body:
          `<p class="em-ink-muted" style="margin:0 0 10px;font-size:13px;line-height:1.55;">You have been invoiced for onboarding only. There is no subscription, no renewal and nothing further to pay unless you choose an access plan.</p>` +
          stepList(billingMechanics(data)),
      }),
    );
  }

  if (data.enabledModules.length) {
    body.push(
      callout(ctx, {
        tone: "success",
        title: "Switched on at your workspace today",
        items: data.enabledModules,
      }),
    );
  }

  if (data.onboardingImpacts.length) {
    body.push(
      section({
        ctx,
        title: "What changes at your workspace during onboarding",
        body: bulletList(data.onboardingImpacts),
      }),
    );
  }

  body.push(cancellationSection(ctx, data, "Cancellation terms"));

  body.push(
    callout(ctx, {
      tone: "info",
      title: "Questions about these invoices",
      text: `Reply to this email or write to ${data.supportEmail}. We would rather answer a billing question before it becomes a cancellation.`,
    }),
  );

  body.push(
    section({
      ctx,
      title: "Invoices",
      body: amountSummary(ctx.tone, [
        { label: "Onboarding & Setup", value: money(data.setupAmount, data.currency) },
        ...(subscription
          ? [{ label: subscription.planName, value: money(subscription.amount, subscription.currency) }]
          : []),
        { label: `Total in ${data.currency}`, value: money(total, data.currency), emphasis: true },
      ]),
    }),
  );

  body.push(section({ ctx, title: "Account", body: definitionList(ctx, accountFields) }));

  body.push(
    section({
      ctx,
      title: "What to do next",
      body: stepList([
        "Pay the onboarding invoice by its due date so implementation can be scheduled.",
        "Sign in using the access details shared separately and confirm your workspace profile.",
        "Check the module access your plan includes, and tell us if something your hospital needs is missing.",
        ...(subscription?.autoRenews && subscription.cadence !== "perpetual"
          ? [
              subscription.nextInvoice
                ? `Put the next invoice date (${formatDate(subscription.nextInvoice)}) in your calendar so the renewal is never a surprise.`
                : "Put the renewal anniversary in your calendar so the next invoice is never a surprise.",
            ]
          : []),
        data.agreementNumber || data.contract.number
          ? `These invoices are issued under ${[
              data.agreementNumber ? `agreement ${data.agreementNumber}` : "",
              data.contract.number ? `contract ${data.contract.number}` : "",
            ]
              .filter(Boolean)
              .join(" and ")}. You can review it in the portal.`
          : "These invoices are issued under your Joan service agreement. You can review it in the portal.",
      ]),
    }),
  );

  body.push(
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;"><tr><td align="center" style="padding:4px 0 0;"><div class="em-ink-faint" style="font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;color:#94a3b8;mso-line-height-rule:exactly;">${escapeHtml(
      portal,
    )}</div></td></tr></table>`,
  );
  body.push(signOff(ctx, { name: "Joan Account Services", org: "Joan Healthcare" }));

  const html = composeMessage({
    ctx,
    preheader: subscription
      ? `${money(data.setupAmount, data.currency)} onboarding and ${money(
          subscription.amount,
          subscription.currency,
        )} subscription, in ${data.currency}.`
      : `${money(data.setupAmount, data.currency)} onboarding, in ${data.currency}.`,
    title: "Your Joan invoices",
    subtitle: `${data.workspaceName} is set up and ready.`,
    lead: `${recipient}, ${data.workspaceName} has been set up on Joan. The invoices below are in ${data.currency}, the workspace billing currency.`,
    reason: `Your workspace's Joan onboarding${subscription ? " and subscription" : ""} invoices are itemised in full below (${data.currency}).`,
    footerNote: "No clinical information is included in billing notices.",
    metadata: [
      {
        label: "Billing period",
        value: subscription ? subscription.cadenceLabel : "Onboarding only",
      },
    ],
    body,
  });

  const text = txt()
    .title(`${recipient},`)
    .paragraph(`${data.workspaceName} is set up on Joan. Your billing details are below.`)
    .paragraph(`All amounts are in ${data.currency}, the workspace billing currency.`)
    .heading("Onboarding & setup")
    .fields([
      ["Invoice", data.setupInvoiceNumber || "issued separately"],
      ["Amount", money(data.setupAmount, data.currency)],
      ["Due", data.setupDueDate ? formatDate(data.setupDueDate) : "on issue"],
    ])
    .paragraph("What the onboarding fee covers:")
    .bullets(
      data.setupPhases.map(
        (phase) => `${phase.item}: ${money(phase.amount, data.setupCurrency)}`,
      ),
    )
    .heading(subscription ? `Subscription — ${subscription.planName.toUpperCase()}` : "Subscription")
    .paragraph(
      subscription
        ? [
            `Invoice:      ${subscription.invoiceNumber || "issued separately"}`,
            `Amount:       ${money(subscription.amount, subscription.currency)}`,
            `Cadence:      ${subscription.cadenceLabel}`,
            `Due:          ${subscription.dueDate ? formatDate(subscription.dueDate) : "on issue"}`,
            ...(subscription.periodEnd ? [`Period ends:  ${formatDate(subscription.periodEnd)}`] : []),
            ...(subscription.nextInvoice
              ? [`Next invoice: ${formatDate(subscription.nextInvoice)}`]
              : []),
            "",
            renewalSentence(data),
          ].join("\n")
        : "None. You have been invoiced for onboarding only, so there is no subscription and no renewal date to miss.",
    )
    .heading("How billing works from here")
    .numbered(billingMechanics(data));

  if (data.enabledModules.length) {
    text.heading("Switched on at your workspace today").bullets(data.enabledModules);
  }
  if (data.onboardingImpacts.length) {
    text
      .heading("What changes at your workspace during onboarding")
      .bullets(data.onboardingImpacts);
  }
  text
    .heading(data.cancellationHeadline)
    .paragraph("To cancel:")
    .bullets(data.cancellationRequirements)
    .paragraph("What happens when it ends:")
    .bullets(data.cancellationEffects)
    .link("Open billing", `${portal}/billing`)
    .paragraph(`Questions? Reply to this email or write to ${data.supportEmail}.`);

  return {
    subject: subscription
      ? `Your Joan onboarding and subscription invoices for ${data.workspaceName}`
      : `Your Joan onboarding invoice for ${data.workspaceName}`,
    html,
    text: text.build(),
    reason: "Billing notices are sent to verified workspace administrators only.",
  };
}

/**
 * Rich rendering for the three commercial events. Every other workflow event
 * continues through the existing catalogue renderer, so isolation and recovery
 * behavior are unchanged.
 */
export function buildRichEmail(input: {
  event: string;
  recipientName: string;
  tenantName?: string;
  slug?: string;
  data: RichEmailData;
}): RichEmail | null {
  const richEvents = [
    "tenant.provisioning.report",
    "platform.provisioning.ready",
    "platform.invoice.created",
    "tenant.invoice.created",
  ];
  if (!richEvents.includes(input.event)) return null;

  const { ctx, data } = contextFor(input);
  if (input.event === "tenant.provisioning.report") {
    return provisioningReport({ event: input.event, recipientName: input.recipientName, ctx, data });
  }
  if (input.event === "platform.provisioning.ready") {
    return provisioningCopy({ ctx, data });
  }
  return invoiceStatement({ recipientName: input.recipientName, ctx, data });
}
