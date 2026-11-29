/**
 * Shared, intentionally minimal model for transactional emails.
 *
 * Emails are notifications, not clinical records: models may contain scheduling
 * metadata and references, never diagnoses, results values, or note text.
 */

export type EmailTone = "info" | "success" | "warning" | "critical";

export type EmailIconName =
  | "provisioning"
  | "invoice"
  | "user"
  | "calendar"
  | "lab"
  | "prescription"
  | "alert"
  | "message"
  | "report"
  | "security"
  | "billing";

export const EMAIL_ICON_FILES: Record<EmailIconName, string> = {
  provisioning: "icon-provisioning.png",
  invoice: "icon-invoice.png",
  user: "icon-user.png",
  calendar: "icon-calendar.png",
  lab: "icon-lab.png",
  prescription: "icon-prescription.png",
  alert: "icon-alert.png",
  message: "icon-message.png",
  report: "icon-report.png",
  security: "icon-security.png",
  billing: "icon-billing.png",
};

export type EmailFact = { label: string; value: string };
export type EmailSection = { title: string; body?: string; bullets?: string[] };
export type EmailCta = { label: string; url: string };

export interface MedicalEmailModel {
  /** Stable machine-readable event id, stored in the email log. */
  event: string;
  eyebrow: string;
  heading: string;
  intro: string;
  recipientName: string;
  tenantName?: string;
  tone: EmailTone;
  icon: EmailIconName;
  badge?: string;
  facts?: EmailFact[];
  steps?: string[];
  sections?: EmailSection[];
  primaryCta?: EmailCta;
  secondaryCta?: EmailCta;
  note?: string;
  supportEmail?: string;
  appUrl: string;
  privacyUrl?: string;
  termsUrl?: string;
  year?: number;
}
