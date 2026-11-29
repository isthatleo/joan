/**
 * Shared outbound identity rules.
 *
 * The display name is normalized on every send so environment values such as
 * `Joan <no-reply@joanhealth.tech>` cannot produce inconsistent sender names.
 */
export const JOAN_SENDER_NAME = "Joan HealthCare";
export const BILLING_FROM_EMAIL = "billing@joanhealth.tech";

const BILLING_EVENTS = new Set([
  "platform.invoice.created",
  "platform.invoice.paid",
  "platform.invoice.overdue",
  "tenant.invoice.created",
  "tenant.invoice.overdue",
  "tenant.invoice.paid",
]);

type EmailIdentityInput = {
  templateName?: string;
  template?: { templateName?: string };
  tags?: Array<{ name: string; value: string }>;
};

export function addressOnly(value: string) {
  const trimmed = String(value || "").trim();
  const bracketed = trimmed.match(/<([^>]+)>/);
  return (bracketed?.[1] || trimmed).trim();
}

export function brandedFrom(email: string) {
  return `${JOAN_SENDER_NAME} <${addressOnly(email)}>`;
}

export function isBillingEvent(payload: EmailIdentityInput) {
  const taggedEvent = payload.tags?.find((tag) => tag.name === "event")?.value;
  const event = payload.templateName || payload.template?.templateName || taggedEvent || "";
  return BILLING_EVENTS.has(event) || /^billing\./.test(event) || /invoice/i.test(event);
}
