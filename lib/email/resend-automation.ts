/**
 * Resend lifecycle automations for Joan.
 *
 * The direct transactional emails in `notify.ts` remain the source of truth for
 * time-sensitive notices. These events only feed opt-in Resend Automations
 * (check-ins, reminders), so a missing provider or a disabled automation never
 * blocks provisioning, billing or workspace access.
 *
 * Safety rules:
 * - event names and payload keys are allowlisted;
 * - no free text, PHI, credentials or patient identifiers are accepted;
 * - only primitive values are forwarded, and strings are bounded;
 * - the recipient address is supplied separately and is never logged here.
 */

import { Resend } from "resend";

import type { WorkflowEvent } from "./catalog";
import { BILLING_FROM_EMAIL, brandedFrom, JOAN_SENDER_NAME, addressOnly } from "./sender";
import { bulletList, definitionList, section, signOff } from "./zyraos/components";
import { emailBaseUrl, resolveEmailContext } from "./zyraos/context";
import type { EmailCategory } from "./zyraos/theme";
import { composeMessage } from "./zyraos/layout";
import { txt } from "./zyraos/text";

export const JOAN_LIFECYCLE_EVENTS = {
  workspaceProvisioned: "joan.workspace.provisioned",
  workspaceActivated: "joan.workspace.activated",
  invoiceCreated: "joan.invoice.created",
  invoicePaid: "joan.invoice.paid",
} as const;

export type LifecycleEventName = (typeof JOAN_LIFECYCLE_EVENTS)[keyof typeof JOAN_LIFECYCLE_EVENTS];

const EVENT_SCHEMAS: Record<LifecycleEventName, Record<string, "string" | "number" | "boolean">> = {
  [JOAN_LIFECYCLE_EVENTS.workspaceProvisioned]: {
    workspaceName: "string",
    workspaceSlug: "string",
    planName: "string",
    dashboardUrl: "string",
    occurredAt: "string",
  },
  [JOAN_LIFECYCLE_EVENTS.workspaceActivated]: {
    workspaceName: "string",
    workspaceSlug: "string",
    occurredAt: "string",
  },
  [JOAN_LIFECYCLE_EVENTS.invoiceCreated]: {
    workspaceName: "string",
    invoiceNumber: "string",
    amount: "number",
    currency: "string",
    dueDate: "string",
    billingUrl: "string",
    occurredAt: "string",
  },
  [JOAN_LIFECYCLE_EVENTS.invoicePaid]: {
    workspaceName: "string",
    invoiceNumber: "string",
    occurredAt: "string",
  },
};

type AutomationTemplateDefinition = {
  name: string;
  alias: string;
  category: EmailCategory;
  subject: string;
  title: string;
  lead: string;
  fields: Array<[string, string]>;
  bullets: string[];
  reason: string;
  variables: string[];
  billing?: boolean;
};

const AUTOMATION_TEMPLATES: AutomationTemplateDefinition[] = [
  {
    name: "Joan · Workspace onboarding check-in",
    alias: "joan-workspace-onboarding-check-in",
    category: "provisioning",
    subject: "How is {{workspaceName}} getting on with Joan?",
    title: "A quick check-in from Joan",
    lead: "Your workspace was provisioned recently. This is a short follow-up, not an action request.",
    fields: [
      ["Workspace", "{{workspaceName}}"],
      ["Plan", "{{planName}}"],
      ["Provisioned", "{{occurredAt}}"],
    ],
    bullets: [
      "Confirm the hospital profile and branding.",
      "Review enabled modules with your care team.",
      "Open the workspace from your normal signed-in session.",
    ],
    reason: "You are receiving this because a Joan workspace was provisioned for your organisation.",
    variables: ["workspaceName", "planName", "workspaceSlug", "dashboardUrl", "occurredAt"],
  },
  {
    name: "Joan · Workspace activation reminder",
    alias: "joan-workspace-activation-reminder",
    category: "access_granted",
    subject: "Ready when you are: {{workspaceName}}",
    title: "Your workspace is ready when you are",
    lead: "Joan has prepared {{workspaceName}}. Sign in when your team is ready to begin.",
    fields: [
      ["Workspace", "{{workspaceName}}"],
      ["Short name", "{{workspaceSlug}}"],
    ],
    bullets: [
      "Sign in through your usual workspace address.",
      "Confirm your role and notification preferences.",
      "Contact support if the workspace does not appear after sign-in.",
    ],
    reason: "You are receiving this because you are the administrator of a provisioned Joan workspace.",
    variables: ["workspaceName", "workspaceSlug", "occurredAt"],
  },
  {
    name: "Joan · Invoice payment reminder",
    alias: "joan-invoice-payment-reminder",
    category: "subscription_invoice",
    subject: "Invoice {{invoiceNumber}} remains open",
    title: "A Joan invoice is still open",
    lead: "Invoice {{invoiceNumber}} for {{workspaceName}} has not yet been recorded as paid.",
    fields: [
      ["Workspace", "{{workspaceName}}"],
      ["Invoice", "{{invoiceNumber}}"],
      ["Amount", "{{currency}} {{amount}}"],
      ["Due", "{{dueDate}}"],
    ],
    bullets: [
      "Open billing from a signed-in session to review the invoice.",
      "Contact billing if payment has already been sent.",
      "Never send card details by email.",
    ],
    reason: "You are receiving this because you are the billing contact for a Joan workspace.",
    variables: ["workspaceName", "invoiceNumber", "amount", "currency", "dueDate", "billingUrl", "occurredAt"],
    billing: true,
  },
];

type AutomationDefinition = {
  name: string;
  trigger: LifecycleEventName;
  templateName: string;
  billing?: boolean;
  steps: Array<Record<string, any>>;
  connections: Array<{ from: string; to: string; type?: string }>;
};

function outboundAddress() {
  return addressOnly(process.env.EMAIL_FROM || "no-reply@joanhealth.tech");
}

function automationTemplateBody(definition: AutomationTemplateDefinition) {
  const ctx = resolveEmailContext({
    category: definition.category,
    baseUrl: emailBaseUrl(),
    portalUrl: emailBaseUrl(),
    tenant: {
      slug: "joan",
      name: "Joan HealthCare",
    },
    referenceSeed: definition.alias,
  });

  const html = composeMessage({
    ctx,
    preheader: definition.subject,
    title: definition.title,
    lead: definition.lead,
    body: [
      section({
        ctx,
        title: "At a glance",
        body: definitionList(
          ctx,
          definition.fields.map(([label, value]) => ({ label, value })),
        ),
        topBorder: false,
      }),
      section({
        ctx,
        title: "Suggested next steps",
        body: bulletList(definition.bullets),
      }),
      section({ ctx, body: signOff(ctx, { org: JOAN_SENDER_NAME }), topBorder: false }),
    ],
    reason: definition.reason,
    footerNote: "No clinical information, credentials or patient identifiers are included in this message.",
  });

  const text = txt()
    .title(definition.title)
    .paragraph(definition.lead)
    .heading("At a glance")
    .fields(definition.fields)
    .heading("Suggested next steps")
    .bullets(definition.bullets)
    .paragraph(definition.reason)
    .build();

  return { html, text };
}

function templateVariables(definition: AutomationTemplateDefinition) {
  const fallbacks: Record<string, string> = {
    workspaceName: "your workspace",
    workspaceSlug: "workspace",
    planName: "your plan",
    dashboardUrl: emailBaseUrl(),
    occurredAt: "recently",
    invoiceNumber: "your invoice",
    amount: "0",
    currency: "USD",
    dueDate: "on issue",
    billingUrl: `${emailBaseUrl()}/billing`,
  };
  return definition.variables.map((key) => ({
    key,
    type: "string" as const,
    fallbackValue: fallbacks[key] ?? "",
  }));
}

function variableMap(keys: string[]) {
  return Object.fromEntries(keys.map((key) => [key, { var: `event.${key}` }]));
}

function automationDefinitions(templateIds: Map<string, string>): AutomationDefinition[] {
  const onboarding = templateIds.get("joan-workspace-onboarding-check-in");
  const activation = templateIds.get("joan-workspace-activation-reminder");
  const reminder = templateIds.get("joan-invoice-payment-reminder");
  const definitions: AutomationDefinition[] = [];

  if (onboarding && activation) {
    definitions.push({
      name: "Joan · Workspace onboarding follow-up",
      trigger: JOAN_LIFECYCLE_EVENTS.workspaceProvisioned,
      templateName: "Joan · Workspace onboarding check-in",
      steps: [
        { key: "trigger", type: "trigger", config: { eventName: JOAN_LIFECYCLE_EVENTS.workspaceProvisioned } },
        { key: "delay", type: "delay", config: { duration: "2 days" } },
        {
          key: "wait_for_activation",
          type: "wait_for_event",
          config: {
            eventName: JOAN_LIFECYCLE_EVENTS.workspaceActivated,
            timeout: "5 days",
            filterRule: {
              type: "rule",
              field: "event.workspaceSlug",
              operator: "eq",
              value: { var: "event.workspaceSlug" },
            },
          },
        },
        {
          key: "send_check_in",
          type: "send_email",
          config: {
            template: { id: onboarding, variables: variableMap(["workspaceName", "planName", "workspaceSlug", "occurredAt"]) },
            from: brandedFrom(outboundAddress()),
          },
        },
      ],
      connections: [
        { from: "trigger", to: "delay" },
        { from: "delay", to: "wait_for_activation" },
        { from: "wait_for_activation", to: "send_check_in", type: "timeout" },
      ],
    });

    definitions.push({
      name: "Joan · Workspace activation nudge",
      trigger: JOAN_LIFECYCLE_EVENTS.workspaceProvisioned,
      templateName: "Joan · Workspace activation reminder",
      steps: [
        { key: "trigger", type: "trigger", config: { eventName: JOAN_LIFECYCLE_EVENTS.workspaceProvisioned } },
        { key: "delay", type: "delay", config: { duration: "5 days" } },
        {
          key: "send_nudge",
          type: "send_email",
          config: {
            template: { id: activation, variables: variableMap(["workspaceName", "workspaceSlug"]) },
            from: brandedFrom(outboundAddress()),
          },
        },
      ],
      connections: [
        { from: "trigger", to: "delay" },
        { from: "delay", to: "send_nudge" },
      ],
    });
  }

  if (reminder) {
    definitions.push({
      name: "Joan · Open invoice reminder",
      trigger: JOAN_LIFECYCLE_EVENTS.invoiceCreated,
      templateName: "Joan · Invoice payment reminder",
      billing: true,
      steps: [
        { key: "trigger", type: "trigger", config: { eventName: JOAN_LIFECYCLE_EVENTS.invoiceCreated } },
        { key: "delay", type: "delay", config: { duration: "3 days" } },
        {
          key: "wait_for_payment",
          type: "wait_for_event",
          config: {
            eventName: JOAN_LIFECYCLE_EVENTS.invoicePaid,
            timeout: "7 days",
            filterRule: {
              type: "rule",
              field: "event.invoiceNumber",
              operator: "eq",
              value: { var: "event.invoiceNumber" },
            },
          },
        },
        {
          key: "send_reminder",
          type: "send_email",
          config: {
            template: {
              id: reminder,
              variables: variableMap(["workspaceName", "invoiceNumber", "amount", "currency", "dueDate"]),
            },
            from: brandedFrom(BILLING_FROM_EMAIL),
          },
        },
      ],
      connections: [
        { from: "trigger", to: "delay" },
        { from: "delay", to: "wait_for_payment" },
        { from: "wait_for_payment", to: "send_reminder", type: "timeout" },
      ],
    });
  }

  return definitions;
}

function resendClient() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) throw new Error("RESEND_API_KEY is not configured");
  return new Resend(apiKey);
}

function shortError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error || "unknown");
  return message.replace(/\s+/g, " ").trim().slice(0, 180);
}

export function sanitizeLifecyclePayload(event: LifecycleEventName, input: Record<string, unknown>) {
  const schema = EVENT_SCHEMAS[event];
  const payload: Record<string, string | number | boolean> = {};
  for (const [key, type] of Object.entries(schema)) {
    const value = input[key];
    if (type === "string") {
      if (typeof value === "string" && value.trim()) payload[key] = value.trim().slice(0, 200);
      continue;
    }
    if (type === "number") {
      const numeric = typeof value === "number" ? value : Number(value);
      if (Number.isFinite(numeric)) payload[key] = numeric;
      continue;
    }
    if (typeof value === "boolean") payload[key] = value;
  }
  return payload;
}

/** Best-effort lifecycle event emission. Never throws into a request path. */
export async function emitResendLifecycleEvent(input: {
  event: LifecycleEventName;
  email: string;
  payload: Record<string, unknown>;
}): Promise<{ ok: boolean; skipped?: string; error?: string }> {
  const email = String(input.email || "").trim().toLowerCase();
  if (!email || !EVENT_SCHEMAS[input.event]) {
    return { ok: false, skipped: "invalid event or recipient" };
  }
  if (!process.env.RESEND_API_KEY?.trim()) {
    return { ok: false, skipped: "RESEND_API_KEY is not configured" };
  }

  try {
    const { error } = await resendClient().events.send({
      event: input.event,
      email,
      payload: sanitizeLifecyclePayload(input.event, input.payload || {}),
    });
    if (error) return { ok: false, error: shortError(error) };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: shortError(error) };
  }
}

type WorkflowAutomationInput = {
  event: WorkflowEvent;
  email: string;
  tenant?: { id: string; slug: string; name: string } | null;
  data?: Record<string, any>;
};

/**
 * Maps an already-verified workflow delivery to lifecycle automation events.
 * Callers must have verified the recipient; this function never resolves users
 * or tenants on its own.
 */
export async function emitAutomationForWorkflow(input: WorkflowAutomationInput) {
  const data = input.data || {};
  const occurredAt = new Date().toISOString();
  const common = {
    workspaceName: input.tenant?.name || data.tenantName || data.workspaceName || "your workspace",
    workspaceSlug: input.tenant?.slug || data.slug || data.workspaceSlug || "",
    occurredAt,
  };

  if (input.event === "tenant.provisioning.report") {
    return emitResendLifecycleEvent({
      event: JOAN_LIFECYCLE_EVENTS.workspaceProvisioned,
      email: input.email,
      payload: {
        ...common,
        planName: data.planName || "Joan workspace plan",
        dashboardUrl: data.tenantLoginUrl || `${emailBaseUrl()}/tenant/${common.workspaceSlug}`,
      },
    });
  }

  if (input.event === "tenant.invoice.created" || input.event === "platform.invoice.created") {
    return emitResendLifecycleEvent({
      event: JOAN_LIFECYCLE_EVENTS.invoiceCreated,
      email: input.email,
      payload: {
        ...common,
        invoiceNumber: data.invoiceNumber || "",
        amount: Number(data.amount || 0),
        currency: data.currency || "USD",
        dueDate: data.dueDate || "",
        billingUrl: `${emailBaseUrl()}/billing`,
      },
    });
  }

  if (input.event === "platform.invoice.paid" || input.event === "tenant.payment.received") {
    return emitResendLifecycleEvent({
      event: JOAN_LIFECYCLE_EVENTS.invoicePaid,
      email: input.email,
      payload: {
        ...common,
        invoiceNumber: data.invoiceNumber || "",
      },
    });
  }

  return { ok: false, skipped: "no lifecycle automation for this event" };
}

/** Explicit activation signal from a verified hospital-admin bootstrap. */
export async function emitWorkspaceActivated(input: {
  email: string;
  tenant: { slug: string; name: string };
}) {
  return emitResendLifecycleEvent({
    event: JOAN_LIFECYCLE_EVENTS.workspaceActivated,
    email: input.email,
    payload: {
      workspaceName: input.tenant.name,
      workspaceSlug: input.tenant.slug,
      occurredAt: new Date().toISOString(),
    },
  });
}

export type ResendAutomationSetupResult = {
  events: Array<{ name: string; status: "created" | "exists" | "failed"; error?: string }>;
  templates: Array<{ name: string; status: "created" | "exists" | "failed"; error?: string }>;
  automations: Array<{ name: string; status: "created" | "exists" | "failed"; error?: string }>;
};

/**
 * Creates the custom events, publishes the Zyraos-style templates, and enables
 * the lifecycle automations. Intended for a one-off admin script or a protected
 * setup job; it is not called during normal requests.
 */
export async function ensureResendAutomationInfrastructure(options: { overwriteTemplates?: boolean } = {}): Promise<ResendAutomationSetupResult> {
  const resend = resendClient();
  const result: ResendAutomationSetupResult = { events: [], templates: [], automations: [] };

  for (const [key, name] of Object.entries(JOAN_LIFECYCLE_EVENTS)) {
    void key;
    try {
      const { error } = await resend.events.create({ name, schema: EVENT_SCHEMAS[name] });
      if (error && !/already exists|duplicate/i.test(shortError(error))) {
        result.events.push({ name, status: "failed", error: shortError(error) });
      } else {
        result.events.push({ name, status: "created" });
      }
    } catch (error) {
      const message = shortError(error);
      result.events.push({
        name,
        status: /already exists|duplicate/i.test(message) ? "exists" : "failed",
        ...(/already exists|duplicate/i.test(message) ? {} : { error: message }),
      });
    }
  }

  for (const definition of AUTOMATION_TEMPLATES) {
    try {
      const existing = await resend.templates.list({ limit: 100 }).catch(() => ({ data: { data: [] } }));
      const found = existing.data?.data?.find((template) => template.name === definition.name);
      if (found && !options.overwriteTemplates) {
        result.templates.push({ name: definition.name, status: "exists" });
        continue;
      }

      const body = automationTemplateBody(definition);
      const from = definition.billing ? brandedFrom(BILLING_FROM_EMAIL) : brandedFrom(outboundAddress());
      let templateId = found?.id;

      if (found && options.overwriteTemplates) {
        const { error } = await resend.templates.update(found.id, {
          subject: definition.subject,
          html: body.html,
          text: body.text,
          from,
          replyTo: definition.billing ? BILLING_FROM_EMAIL : "support@joanhealth.tech",
          variables: templateVariables(definition),
        });
        if (error) throw new Error(shortError(error));
      } else {
        const created = await resend.templates.create({
          name: definition.name,
          alias: definition.alias,
          subject: definition.subject,
          html: body.html,
          text: body.text,
          from,
          replyTo: definition.billing ? BILLING_FROM_EMAIL : "support@joanhealth.tech",
          variables: templateVariables(definition),
        });
        const response = await created;
        if (response.error) throw new Error(shortError(response.error));
        templateId = response.data?.id;
      }

      if (!templateId) throw new Error("Template id was not returned");
      const published = await resend.templates.publish(templateId);
      if (published.error) throw new Error(shortError(published.error));
      result.templates.push({ name: definition.name, status: "created" });
    } catch (error) {
      result.templates.push({ name: definition.name, status: "failed", error: shortError(error) });
    }
  }

  const templateIds = new Map<string, string>();
  try {
    const listed = await resend.templates.list({ limit: 100 });
    for (const template of listed.data?.data || []) {
      templateIds.set(template.name, template.id);
    }
  } catch {
    // Templates created in this run are already reflected in the failed/created
    // result above; a list failure here only means automations cannot be wired.
  }

  const existingAutomations = await resend.automations.list({ limit: 100 }).catch(() => ({ data: { data: [] } }));
  const existingNames = new Set((existingAutomations.data?.data || []).map((automation) => automation.name));

  for (const definition of automationDefinitions(templateIds)) {
    if (existingNames.has(definition.name)) {
      result.automations.push({ name: definition.name, status: "exists" });
      continue;
    }
    try {
      const { error } = await resend.automations.create({
        name: definition.name,
        status: "enabled",
        steps: definition.steps as any,
        connections: definition.connections as any,
      });
      if (error) throw new Error(shortError(error));
      result.automations.push({ name: definition.name, status: "created" });
    } catch (error) {
      result.automations.push({ name: definition.name, status: "failed", error: shortError(error) });
    }
  }

  return result;
}
