import { getEmailAssetBaseUrl } from "./render";
import type { EmailFact, MedicalEmailModel } from "./model";

/**
 * Central catalogue of every transactional email Joan sends.
 *
 * Copy rules:
 * - No clinical values, diagnoses, note text, or patient identifiers in email.
 * - Subject lines never name a patient.
 * - Links always deep-link into the authenticated app, never to raw records.
 */
export const WORKFLOW_EVENTS = [
  "platform.provisioning.started",
  "platform.provisioning.ready",
  "platform.provisioning.failed",
  "platform.upgrade_request",
  "platform.invoice.created",
  "platform.invoice.paid",
  "platform.invoice.overdue",
  "platform.security_alert",
  "platform.feedback.received",
  "tenant.provisioning.report",
  "tenant.welcome",
  "tenant.portal_access.ready",
  "tenant.user.added",
  "tenant.user.role_changed",
  "tenant.user.deactivated",
  "tenant.password_reset_requested",
  "tenant.password_changed",
  "tenant.two_factor_enabled",
  "tenant.security.login_alert",
  "tenant.appointment.booked",
  "tenant.appointment.rescheduled",
  "tenant.appointment.cancelled",
  "tenant.appointment.reminder",
  "tenant.checkin.confirmed",
  "tenant.queue.called",
  "tenant.lab.result.ready",
  "tenant.prescription.issued",
  "tenant.refill.requested",
  "tenant.refill.decision",
  "tenant.invoice.created",
  "tenant.invoice.overdue",
  "tenant.payment.received",
  "tenant.payment.failed",
  "tenant.plan.limit.warning",
  "tenant.report.ready",
  "tenant.feedback.received",
  "tenant.feedback.resolved",
  "tenant.alert.critical",
  "tenant.broadcast.published",
  "tenant.audit.export.ready",
  "tenant.purge.scheduled",
  "tenant.purge.completed",
] as const;

export type WorkflowEvent = (typeof WORKFLOW_EVENTS)[number];

/**
 * Delivery scope for an event. Platform invoices are platform-numbered but are
 * tenant-facing billing notices; every other `platform.*` event is internal and
 * may only be delivered to a verified platform super admin.
 */
export type WorkflowEventScope = "platform" | "platform-invoice" | "tenant";

export function workflowEventScope(event: WorkflowEvent): WorkflowEventScope {
  if (event.startsWith("platform.invoice.")) return "platform-invoice";
  if (event.startsWith("platform.")) return "platform";
  return "tenant";
}

export function workflowEventAllowsScope(
  event: WorkflowEvent,
  scope: "platform" | "tenant",
) {
  const eventScope = workflowEventScope(event);
  return eventScope === "platform-invoice" || eventScope === scope;
}

export type WorkflowEmailInput = {
  event: WorkflowEvent;
  recipientName: string;
  tenantName?: string;
  slug?: string;
  data?: Record<string, string | number | undefined>;
};

export type WorkflowEmail = {
  subject: string;
  model: MedicalEmailModel;
};

function appUrl() {
  return getEmailAssetBaseUrl();
}

function tenantPath(slug: string | undefined, path: string) {
  return slug ? `${appUrl()}/tenant/${slug}${path}` : `${appUrl()}/`;
}

function platformPath(path: string) {
  return `${appUrl()}/super-admin${path}`;
}

function clip(value: string, max = 120) {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function facts(entries: Array<[string, string | number | undefined]>): EmailFact[] {
  return entries
    .filter((entry): entry is [string, string | number] => entry[1] !== undefined && entry[1] !== "")
    .map(([label, value]) => ({ label: clip(label, 48), value: clip(String(value)) }));
}

/**
 * Every catalogue event has explicit next-step guidance, so no workflow can
 * degrade into a bare subject line. Per-event copy above always wins; this is
 * the guaranteed minimum for the premium template.
 */
const EVENT_GUIDANCE: Record<WorkflowEvent, { steps: string[]; note: string }> = {
  "platform.provisioning.started": {
    steps: ["Watch the provisioning queue for branch creation.", "Confirm registry seeding completes.", "Notify the administrator only after the workspace is ready."],
    note: "Provisioning details are visible only to platform super admins.",
  },
  "platform.provisioning.ready": {
    steps: ["Sign in with the credentials shared separately.", "Complete the organisation profile.", "Invite your team."],
    note: "Credentials are never included in this email.",
  },
  "platform.provisioning.failed": {
    steps: ["Open the provisioning run.", "Resolve the reported stage failure.", "Retry and confirm activation."],
    note: "No clinical data is included in provisioning notices.",
  },
  "platform.upgrade_request": {
    steps: ["Open the billing queue.", "Confirm the requested plan with the workspace.", "Apply the plan change and notify billing."],
    note: "Plan changes are completed only in the platform console.",
  },
  "platform.invoice.created": {
    steps: ["Open the billing area.", "Confirm the invoice details.", "Arrange payment before the due date."],
    note: "Invoice amounts are never shared by email with clinical data.",
  },
  "platform.invoice.paid": {
    steps: ["Open billing to view the receipt.", "Confirm the payment reference.", "Contact billing if anything looks incorrect."],
    note: "Keep this receipt for your records; no action is required.",
  },
  "platform.invoice.overdue": {
    steps: ["Open the overdue invoice.", "Arrange payment promptly.", "Contact billing if payment was already sent."],
    note: "Workspace features remain available while billing is reviewed.",
  },
  "platform.security_alert": {
    steps: ["Open the audit log.", "Confirm the event details.", "Escalate anything you do not recognise."],
    note: "Never approve access from an email link alone.",
  },
  "platform.feedback.received": {
    steps: ["Open the feedback queue.", "Read the submission in the console.", "Reply through the authenticated console."],
    note: "Message content is intentionally omitted from this email.",
  },
  "tenant.provisioning.report": {
    steps: ["Open the workspace and confirm your profile.", "Review the invoices and onboarding breakdown.", "Check the enabled modules with your care team."],
    note: "This provisioning record contains no credentials, patient records or clinical data.",
  },
  "tenant.welcome": {
    steps: ["Confirm your profile and preferences.", "Review your role permissions.", "Open your tailored dashboard."],
    note: "Joan emails never ask for your password or one-time code.",
  },
  "tenant.portal_access.ready": {
    steps: ["Open the portal with the secure link.", "Sign in with credentials provided by your clinic.", "Change your password when prompted."],
    note: "Joan emails never include passwords or one-time codes.",
  },
  "tenant.user.added": {
    steps: ["Sign in with the notified email address.", "Set or confirm your password.", "Enable two-factor authentication."],
    note: "Contact your administrator if you did not expect this invitation.",
  },
  "tenant.user.role_changed": {
    steps: ["Sign in to review your access.", "Confirm the new role with your administrator.", "Update your notification preferences if needed."],
    note: "If you do not recognise this change, contact your workspace administrator.",
  },
  "tenant.user.deactivated": {
    steps: ["Contact your workspace administrator.", "Confirm whether access will be restored.", "Sign in again once access returns."],
    note: "No clinical information is included in access notices.",
  },
  "tenant.password_reset_requested": {
    steps: ["Open the reset link below.", "Choose a strong new password.", "Sign in and review recent account activity."],
    note: "If you did not request this, you can ignore the email.",
  },
  "tenant.password_changed": {
    steps: ["Sign in with your new password.", "Update saved credentials on trusted devices.", "Contact support if this was not you."],
    note: "Your password is never included in email.",
  },
  "tenant.two_factor_enabled": {
    steps: ["Store your recovery codes securely.", "Use your authenticator for every sign-in.", "Contact support if you lose access."],
    note: "Two-factor codes are never sent by email.",
  },
  "tenant.security.login_alert": {
    steps: ["Review the device and location details.", "Change your password if you do not recognise them.", "Contact support if you need help."],
    note: "Joan support will never ask for your password or one-time code.",
  },
  "tenant.appointment.booked": {
    steps: ["Confirm the date and time below.", "Arrive a few minutes early.", "Bring your appointment reference."],
    note: "Clinical details are only available after you sign in.",
  },
  "tenant.appointment.rescheduled": {
    steps: ["Review the updated date and time.", "Update your travel plans.", "Contact the clinic if the new time does not work."],
    note: "Clinical details are only available after you sign in.",
  },
  "tenant.appointment.cancelled": {
    steps: ["Review the cancellation notice.", "Contact the clinic to rebook.", "Ignore any older reminder for this appointment."],
    note: "No clinical details are included in this email.",
  },
  "tenant.appointment.reminder": {
    steps: ["Review the appointment time.", "Bring any relevant records and a photo ID.", "Sign in if you need visit details."],
    note: "Clinical details are only available after you sign in.",
  },
  "tenant.checkin.confirmed": {
    steps: ["Remain available for updates.", "Keep your reference handy.", "Proceed when your department calls you."],
    note: "Check-in notices do not contain clinical details.",
  },
  "tenant.queue.called": {
    steps: ["Proceed to the consultation area.", "Bring your reference and any records.", "Ask staff if you need assistance."],
    note: "Queue notices never include clinical information.",
  },
  "tenant.lab.result.ready": {
    steps: ["Sign in to view the result.", "Review it with your clinician.", "Contact the clinic with questions."],
    note: "Results and clinical context are never included in email notifications.",
  },
  "tenant.prescription.issued": {
    steps: ["Sign in to review the prescription.", "Confirm collection or delivery options.", "Contact the pharmacy with questions."],
    note: "Medication details are only displayed after you sign in.",
  },
  "tenant.refill.requested": {
    steps: ["Wait for your care team to review the request.", "Check back here for an update.", "Contact the clinic if you need to change the request."],
    note: "Medication details are never included in refill emails.",
  },
  "tenant.refill.decision": {
    steps: ["Sign in to review the decision.", "Follow the next step shown in the portal.", "Contact the pharmacy if you need help."],
    note: "Refill emails never include medication details.",
  },
  "tenant.invoice.created": {
    steps: ["Open the invoice in billing.", "Confirm the amount and due date.", "Arrange payment before the deadline."],
    note: "Invoices are only accessible to authorised users.",
  },
  "tenant.invoice.overdue": {
    steps: ["Open the overdue invoice.", "Arrange payment promptly.", "Contact billing if payment was already sent."],
    note: "No clinical information is included in billing notices.",
  },
  "tenant.payment.received": {
    steps: ["Open billing to view the receipt.", "Confirm the payment reference.", "Contact billing if anything looks incorrect."],
    note: "Keep this receipt for your records; no action is required.",
  },
  "tenant.payment.failed": {
    steps: ["Open billing to review the attempt.", "Check your payment method.", "Retry or contact billing for help."],
    note: "Never send card details by email.",
  },
  "tenant.plan.limit.warning": {
    steps: ["Review usage in the plan overview.", "Archive records you no longer need.", "Compare plans if you need more capacity."],
    note: "This is advisory only. No features have been disabled.",
  },
  "tenant.report.ready": {
    steps: ["Sign in to open the report.", "Download it from the reports area.", "Share it only with authorised recipients."],
    note: "Reports require an authenticated session with permission.",
  },
  "tenant.feedback.received": {
    steps: ["Open the feedback item.", "Review the routing details.", "Respond from the authenticated console."],
    note: "Submission content is intentionally omitted from this email.",
  },
  "tenant.feedback.resolved": {
    steps: ["Open the feedback item.", "Review the resolution note.", "Reply if you need further help."],
    note: "Resolution details are shown only after sign-in.",
  },
  "tenant.alert.critical": {
    steps: ["Open the alert in the workspace.", "Confirm the affected area.", "Escalate through your incident process."],
    note: "Operational alerts never contain patient clinical details.",
  },
  "tenant.broadcast.published": {
    steps: ["Open the announcement.", "Read the full message in the workspace.", "Reply through the app if needed."],
    note: "Announcement content is not reproduced in email.",
  },
  "tenant.audit.export.ready": {
    steps: ["Sign in to open audit logs.", "Download the export.", "Store it according to your retention policy."],
    note: "Download links require an authenticated session with audit permissions.",
  },
  "tenant.purge.scheduled": {
    steps: ["Review the workspace archive schedule.", "Export any records your organisation must retain.", "Contact support if the date needs to change."],
    note: "This notice contains only workspace metadata and never includes patient information.",
  },
  "tenant.purge.completed": {
    steps: ["Confirm the workspace purge with your administrator.", "Retain this message for your records.", "Contact support if you did not expect this action."],
    note: "Credentials and patient data are never included in this message.",
  },
};

/**
 * Builds the subject and rendering model for a workflow event.
 * All values are escaped by the string renderer before HTML output; text is plain.
 */
export function buildWorkflowEmail(input: WorkflowEmailInput): WorkflowEmail {
  const built = buildWorkflowEmailBase(input);
  const guidance = EVENT_GUIDANCE[input.event];
  return {
    subject: clip(built.subject, 180),
    model: {
      ...built.model,
      steps: built.model.steps?.length ? built.model.steps : guidance.steps,
      note: built.model.note || guidance.note,
    },
  };
}

function buildWorkflowEmailBase(input: WorkflowEmailInput): WorkflowEmail {
  const d = input.data || {};
  const common = {
    recipientName: input.recipientName || "there",
    tenantName: input.tenantName,
    appUrl: appUrl(),
    privacyUrl: `${appUrl()}/privacy`,
    termsUrl: `${appUrl()}/terms`,
  };

  switch (input.event) {
    case "platform.provisioning.started":
      return {
        subject: `Provisioning started: ${input.tenantName || "new tenant"}`,
        model: {
          ...common,
          event: input.event,
          eyebrow: "Platform operations · Provisioning",
          heading: "A new workspace is being prepared",
          intro: "The provisioning worker has started creating an isolated Neon branch and seeding its registry.",
          icon: "provisioning",
          tone: "info",
          badge: "In progress",
          facts: facts([
            ["Workspace", input.tenantName],
            ["Plan", d.plan],
            ["Requested by", d.requestedBy],
          ]),
          steps: [
            "Creating the tenant's dedicated database branch.",
            "Seeding roles, permissions and the administrator account.",
            "Sending a ready notification to the workspace administrator.",
          ],
          primaryCta: { label: "Open provisioning queue", url: platformPath("/system-health") },
        },
      };

    case "platform.provisioning.ready":
      return {
        subject: "Your Joan workspace is ready",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Workspace activation",
          heading: "Your workspace is ready",
          intro: "Your organisation's secure workspace has been provisioned and is ready for your team.",
          icon: "provisioning",
          tone: "success",
          badge: "Active",
          facts: facts([
            ["Workspace", input.tenantName],
            ["Plan", d.plan],
            ["Administrator", d.adminEmail],
          ]),
          steps: [
            "Sign in with the administrator credentials shared separately.",
            "Complete your organisation profile and branding.",
            "Invite your clinical and administrative team.",
          ],
          primaryCta: { label: "Sign in to your workspace", url: tenantPath(input.slug, "/login") },
          note: "For security, never forward account credentials or one-time codes by email.",
        },
      };

    case "platform.provisioning.failed":
      return {
        subject: "Provisioning needs attention",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Platform operations · Action required",
          heading: "Workspace provisioning needs attention",
          intro: "The automated provisioning run did not complete. The workspace is isolated from other tenants while it is reviewed.",
          icon: "alert",
          tone: "critical",
          badge: "Review required",
          facts: facts([
            ["Workspace", input.tenantName],
            ["Stage", d.stage],
            ["Run reference", d.runId],
          ]),
          steps: [
            "Review the provisioning run details in the platform console.",
            "Resolve the reported issue and retry the affected stage.",
            "Confirm the workspace is active before inviting users.",
          ],
          primaryCta: { label: "Review provisioning run", url: platformPath("/system-health") },
        },
      };

    case "platform.upgrade_request":
      return {
        subject: "New plan upgrade request",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Platform billing · Upgrade request",
          heading: "A workspace has requested an upgrade",
          intro: "Review the request and confirm the plan change with the workspace administrator.",
          icon: "billing",
          tone: "info",
          facts: facts([
            ["Workspace", input.tenantName],
            ["Current plan", d.currentPlan],
            ["Requested plan", d.requestedPlan],
            ["Requested by", d.requestedBy],
          ]),
          primaryCta: { label: "Review request", url: platformPath("/billing") },
        },
      };

    case "platform.invoice.created":
    case "platform.invoice.paid":
    case "platform.invoice.overdue": {
      const paid = input.event === "platform.invoice.paid";
      const overdue = input.event === "platform.invoice.overdue";
      return {
        subject: paid ? "Platform invoice paid" : overdue ? "Platform invoice overdue" : "New platform invoice",
        model: {
          ...common,
          event: input.event,
          eyebrow: `Platform billing · ${paid ? "Receipt" : overdue ? "Overdue" : "Invoice"}`,
          heading: paid
            ? "Your platform invoice has been paid"
            : overdue
              ? "A platform invoice is now overdue"
              : "A new platform invoice is available",
          intro: paid
            ? "Thank you. Your payment has been recorded against this workspace."
            : overdue
              ? "Please review the outstanding invoice and arrange payment to avoid service interruption."
              : "Your invoice is available to view and download in the billing area.",
          icon: "invoice",
          tone: overdue ? "warning" : paid ? "success" : "info",
          badge: paid ? "Paid" : overdue ? "Overdue" : "Issued",
          facts: facts([
            ["Invoice", d.invoiceNumber],
            ["Amount", d.amount],
            ["Due date", d.dueDate],
            ["Workspace", input.tenantName],
          ]),
          primaryCta: { label: "View invoice", url: tenantPath(input.slug, "/billing/platform-invoices") },
        },
      };
    }

    case "platform.security_alert":
      return {
        subject: "Platform security notification",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Platform security",
          heading: "A platform security event was recorded",
          intro: "Review the event in the platform console. No clinical data is transmitted in this email.",
          icon: "security",
          tone: "warning",
          badge: "Security",
          facts: facts([
            ["Event", d.eventType],
            ["Time", d.occurredAt],
            ["Workspace", input.tenantName],
          ]),
          primaryCta: { label: "Review audit log", url: platformPath("/audit-logs") },
          note: "Never approve access requests from an email link alone. Sign in directly to verify.",
        },
      };

    case "platform.feedback.received":
      return {
        subject: "New platform feedback",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Platform feedback",
          heading: "Feedback requires platform review",
          intro: "A new message has been submitted through the public feedback channel.",
          icon: "message",
          tone: "info",
          facts: facts([
            ["Reference", d.reference],
            ["Topic", d.topic],
            ["Priority", d.priority],
            ["Received", d.receivedAt],
          ]),
          primaryCta: { label: "Review feedback", url: platformPath("/feedback") },
          note: "Open the authenticated platform console to read the submission and respond.",
        },
      };

    case "tenant.provisioning.report":
      return {
        subject: `${input.tenantName || "Your workspace"} is live on Joan — your provisioning summary`,
        model: {
          ...common,
          event: input.event,
          eyebrow: "Workspace activation · Provisioning record",
          heading: `${input.tenantName || "Your workspace"} is live`,
          intro: "Your Joan hospital workspace has been provisioned. This record summarises what was built, invoiced and enabled.",
          icon: "provisioning",
          tone: "success",
          badge: "Provisioned",
          facts: facts([
            ["Workspace", input.tenantName],
            ["Plan", d.plan],
            ["Administrator", d.adminEmail],
            ["Setup invoice", d.setupInvoiceNumber || d.invoiceNumber],
            ["Subscription invoice", d.subscriptionInvoiceNumber],
          ]),
          steps: [
            "Open the workspace using the access details shared separately.",
            "Review the onboarding breakdown and invoices above.",
            "Confirm the enabled modules with your care team.",
          ],
          primaryCta: { label: "Open workspace", url: tenantPath(input.slug, "/login") },
          note: "Credentials, patient records and clinical details are never included in this email.",
        },
      };

    case "tenant.welcome":
      return {
        subject: "Welcome to your Joan workspace",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Welcome",
          heading: "Welcome to Joan",
          intro: `${input.tenantName || "Your organisation"} is now using Joan to coordinate care and operations.`,
          icon: "provisioning",
          tone: "success",
          badge: "Getting started",
          facts: facts([
            ["Workspace", input.tenantName],
            ["Role", d.role],
            ["Support", d.supportEmail],
          ]),
          steps: [
            "Confirm your profile and notification preferences.",
            "Review your role permissions with your administrator.",
            "Open your workspace to see your tailored dashboard.",
          ],
          primaryCta: { label: "Open workspace", url: tenantPath(input.slug, "/dashboard") },
          note: "Joan emails never ask for your password or one-time code.",
        },
      };

    case "tenant.portal_access.ready":
      return {
        subject: "Your patient portal access is ready",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Patient portal · Access",
          heading: "Your portal access is ready",
          intro: `Your ${d.portal || "patient"} portal account for ${input.tenantName || "your clinic"} is ready. Sign in securely to access your health information.`,
          icon: "security",
          tone: "success",
          facts: facts([
            ["Portal", d.portal],
            ["Ready on", d.updatedAt || d.readyAt],
          ]),
          steps: [
            "Open the portal using the secure link below.",
            "Sign in with the credentials provided by your clinic during registration.",
            "Contact your clinic if you need help accessing your account.",
          ],
          primaryCta: { label: "Open patient portal", url: String(d.loginUrl || tenantPath(input.slug, "/login")) },
          note: "Joan emails never include passwords or one-time codes. Contact the clinic if you did not expect this message.",
        },
      };

    case "tenant.user.added":
      return {
        subject: "You have been added to a Joan workspace",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Account access",
          heading: "You've been added to a workspace",
          intro: `An administrator at ${input.tenantName || "your organisation"} added your account to Joan.`,
          icon: "user",
          tone: "info",
          facts: facts([
            ["Workspace", input.tenantName],
            ["Role", d.role],
            ["Added by", d.addedBy],
          ]),
          steps: [
            "Sign in using the email address this notification was sent to.",
            "Set or confirm your password if prompted.",
            "Enable two-factor authentication in your security settings.",
          ],
          primaryCta: { label: "Sign in", url: tenantPath(input.slug, "/login") },
        },
      };

    case "tenant.user.role_changed":
      return {
        subject: "Your workspace role has changed",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Account access",
          heading: "Your role has been updated",
          intro: `Your access level in ${input.tenantName || "your workspace"} has changed.`,
          icon: "security",
          tone: "info",
          facts: facts([
            ["New role", d.role],
            ["Changed by", d.changedBy],
            ["Effective", d.effectiveAt],
          ]),
          primaryCta: { label: "Review your access", url: tenantPath(input.slug, "/settings") },
          note: "If you do not recognise this change, contact your workspace administrator.",
        },
      };

    case "tenant.user.deactivated":
      return {
        subject: "Your workspace access has been paused",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Account access",
          heading: "Your access has been paused",
          intro: `Your account in ${input.tenantName || "your workspace"} is no longer active.`,
          icon: "security",
          tone: "warning",
          facts: facts([
            ["Workspace", input.tenantName],
            ["Changed by", d.changedBy],
          ]),
          primaryCta: { label: "Contact support", url: `${appUrl()}/contact` },
        },
      };

    case "tenant.password_reset_requested":
      return {
        subject: "Reset your Joan password",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Account security",
          heading: "Reset your password",
          intro: "A password reset was requested for your Joan account.",
          icon: "security",
          tone: "warning",
          facts: facts([
            ["Requested at", d.requestedAt],
            ["Expires in", d.expiresIn || "30 minutes"],
          ]),
          steps: [
            "Open the sign-in page.",
            "Choose Forgot password and complete the reset you started.",
            "Sign in and review recent account activity.",
          ],
          primaryCta: { label: "Open sign-in", url: tenantPath(input.slug, "/login") },
          note: "If you did not request this, you can ignore this email. Joan support will never ask you to forward a reset link or code.",
        },
      };

    case "tenant.password_changed":
      return {
        subject: "Your Joan password was changed",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Account security",
          heading: "Your password has been updated",
          intro: "Your Joan account password was changed successfully.",
          icon: "security",
          tone: "success",
          facts: facts([
            ["Changed at", d.changedAt],
            ["Workspace", input.tenantName],
          ]),
          primaryCta: { label: "Open workspace", url: tenantPath(input.slug, "/settings") },
          note: "If this wasn't you, contact your administrator or support immediately.",
        },
      };

    case "tenant.two_factor_enabled":
      return {
        subject: "Two-factor authentication enabled",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Account security",
          heading: "Two-factor authentication is on",
          intro: "Your account is now protected with an additional verification step.",
          icon: "security",
          tone: "success",
          facts: facts([["Enabled at", d.enabledAt]]),
          steps: ["Store your recovery codes securely.", "Use your authenticator app for every sign-in."],
          primaryCta: { label: "Review security settings", url: tenantPath(input.slug, "/settings") },
        },
      };

    case "tenant.security.login_alert":
      return {
        subject: "New sign-in to your Joan account",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Account security",
          heading: "A new sign-in was recorded",
          intro: "Your account was signed in from a device or location we haven't seen recently.",
          icon: "security",
          tone: "warning",
          facts: facts([
            ["Time", d.occurredAt],
            ["Device", d.device],
            ["Location", d.location],
          ]),
          primaryCta: { label: "Review security settings", url: tenantPath(input.slug, "/settings") },
          note: "If this wasn't you, change your password and contact support.",
        },
      };

    case "tenant.appointment.booked":
    case "tenant.appointment.rescheduled":
    case "tenant.appointment.cancelled":
    case "tenant.appointment.reminder": {
      const booked = input.event === "tenant.appointment.booked";
      const cancelled = input.event === "tenant.appointment.cancelled";
      const reminder = input.event === "tenant.appointment.reminder";
      const verb = booked ? "confirmed" : cancelled ? "cancelled" : reminder ? "reminder for" : "rescheduled";
      return {
        subject: booked
          ? "Your appointment is confirmed"
          : cancelled
            ? "Your appointment has been cancelled"
            : reminder
              ? "Appointment reminder"
              : "Your appointment has been rescheduled",
        model: {
          ...common,
          event: input.event,
          eyebrow: `Appointments · ${booked ? "Confirmed" : cancelled ? "Cancelled" : "Update"}`,
          heading: booked
            ? "Your appointment is confirmed"
            : cancelled
              ? "Your appointment was cancelled"
              : reminder
                ? "You have an upcoming appointment"
                : "Your appointment changed",
          intro: `Your appointment at ${input.tenantName || "your clinic"} has been ${verb}.`,
          icon: "calendar",
          tone: cancelled ? "warning" : reminder ? "info" : "success",
          badge: cancelled ? "Cancelled" : booked ? "Confirmed" : "Updated",
          facts: facts([
            ["Date", d.date],
            ["Time", d.time],
            ["Department", d.department],
            ["Reference", d.reference],
          ]),
          steps: cancelled
            ? ["Contact the clinic if you need to rebook."]
            : ["Arrive a few minutes early with any relevant records.", "Bring a photo ID and your appointment reference."],
          primaryCta: { label: "View appointments", url: tenantPath(input.slug, "/appointments") },
          note: "Clinical details are only available after you sign in.",
        },
      };
    }

    case "tenant.checkin.confirmed":
    case "tenant.queue.called": {
      const called = input.event === "tenant.queue.called";
      return {
        subject: called ? "It's your turn" : "Check-in confirmed",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Waiting room",
          heading: called ? "You're next in the queue" : "You're checked in",
          intro: called
            ? "A clinician is ready to see you. Please proceed to the consultation area."
            : "Your check-in is complete. Please remain available for updates.",
          icon: "calendar",
          tone: "success",
          badge: called ? "Now" : "Checked in",
          facts: facts([
            ["Reference", d.reference],
            ["Department", d.department],
            ["Estimated wait", d.waitTime],
          ]),
          primaryCta: { label: "View visit details", url: tenantPath(input.slug, "/patient-portal/appointments") },
        },
      };
    }

    case "tenant.lab.result.ready":
      return {
        subject: "A new lab result is available",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Results · Secure notice",
          heading: "Your result is ready",
          intro: "A new laboratory result has been filed. Sign in to view it and discuss it with your clinician.",
          icon: "lab",
          tone: "info",
          badge: "New result",
          facts: facts([
            ["Filed on", d.filedAt],
            ["Reference", d.reference],
            ["Requested by", d.requestedBy],
          ]),
          primaryCta: { label: "View result securely", url: tenantPath(input.slug, "/patient-portal/results") },
          note: "Results and clinical context are never included in email notifications.",
        },
      };

    case "tenant.prescription.issued":
      return {
        subject: "A prescription has been issued",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Pharmacy · Secure notice",
          heading: "A new prescription is available",
          intro: "Your clinician has issued a prescription. Sign in to review the details and collection options.",
          icon: "prescription",
          tone: "info",
          facts: facts([
            ["Issued on", d.issuedAt],
            ["Reference", d.reference],
          ]),
          primaryCta: { label: "View prescriptions", url: tenantPath(input.slug, "/patient-portal/prescriptions") },
          note: "Medication details are only displayed after you sign in.",
        },
      };

    case "tenant.refill.requested":
    case "tenant.refill.decision": {
      const approved = d.decision === "approved";
      const requested = input.event === "tenant.refill.requested";
      return {
        subject: requested ? "Refill request received" : approved ? "Refill approved" : "Refill update",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Pharmacy · Refill",
          heading: requested ? "Your refill request was received" : approved ? "Your refill was approved" : "Your refill request was updated",
          intro: requested
            ? "Your request has been sent to your care team for review."
            : approved
              ? "Your refill has been approved and is ready for the next step."
              : "Your care team has reviewed your refill request. Sign in for details.",
          icon: "prescription",
          tone: requested ? "info" : approved ? "success" : "warning",
          badge: requested ? "In review" : approved ? "Approved" : "Updated",
          facts: facts([
            ["Reference", d.reference],
            ["Updated", d.updatedAt],
            ["Decision", requested ? undefined : String(d.decision || "updated").replace(/_/g, " ")],
          ]),
          primaryCta: { label: "View prescriptions", url: tenantPath(input.slug, "/patient-portal/prescriptions") },
        },
      };
    }

    case "tenant.invoice.created":
    case "tenant.invoice.overdue":
    case "tenant.payment.received":
    case "tenant.payment.failed": {
      const received = input.event === "tenant.payment.received";
      const failed = input.event === "tenant.payment.failed";
      const overdue = input.event === "tenant.invoice.overdue";
      return {
        subject: received
          ? "Payment received"
          : failed
            ? "Payment could not be processed"
            : overdue
              ? "Invoice overdue"
              : "New invoice available",
        model: {
          ...common,
          event: input.event,
          eyebrow: `Billing · ${received ? "Receipt" : failed || overdue ? "Attention" : "Invoice"}`,
          heading: received
            ? "We received your payment"
            : failed
              ? "Your payment needs attention"
              : overdue
                ? "An invoice is overdue"
                : "A new invoice is available",
          intro: received
            ? "Thank you. Your payment has been recorded."
            : failed
              ? "The payment attempt could not be completed. Please check your payment method."
              : overdue
                ? "Please review the outstanding invoice in your billing area."
                : "You can review and download your invoice at any time.",
          icon: "invoice",
          tone: received ? "success" : failed || overdue ? "warning" : "info",
          badge: received ? "Paid" : failed ? "Failed" : overdue ? "Overdue" : "Issued",
          facts: facts([
            ["Invoice", d.invoiceNumber],
            ["Amount", d.amount],
            ["Due date", d.dueDate],
            ["Reference", d.reference],
          ]),
          primaryCta: { label: "View billing", url: tenantPath(input.slug, "/billing") },
        },
      };
    }

    case "tenant.plan.limit.warning":
      return {
        subject: "Your plan usage is approaching a limit",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Workspace plan",
          heading: "You're approaching a plan limit",
          intro: "Your workspace can keep working without interruption. Review usage and consider upgrading when convenient.",
          icon: "report",
          tone: "warning",
          badge: "Advisory",
          facts: facts([
            ["Resource", d.resource],
            ["Used", d.used],
            ["Plan limit", d.limit],
            ["Plan", d.plan],
          ]),
          steps: [
            "Review usage in the plan overview.",
            "Archive records you no longer actively need.",
            "Compare plans if you need a higher allowance.",
          ],
          primaryCta: { label: "Review usage", url: tenantPath(input.slug, "/billing") },
          note: "This is an advisory notice. No features have been disabled.",
        },
      };

    case "tenant.report.ready":
      return {
        subject: "A report is ready to download",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Reports",
          heading: "Your report is ready",
          intro: "A report you requested has been generated and is available in the workspace.",
          icon: "report",
          tone: "info",
          facts: facts([
            ["Report", d.reportName],
            ["Generated", d.generatedAt],
            ["Requested by", d.requestedBy],
          ]),
          primaryCta: { label: "Download report", url: tenantPath(input.slug, "/accountant/reports") },
          note: "Reports are only accessible to signed-in users with the required permission.",
        },
      };

    case "tenant.feedback.received":
    case "tenant.feedback.resolved": {
      const resolved = input.event === "tenant.feedback.resolved";
      return {
        subject: resolved ? "Your feedback was resolved" : "Feedback received",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Feedback",
          heading: resolved ? "Your feedback has been resolved" : "We received your feedback",
          intro: resolved
            ? "Thank you for helping us improve. Your feedback has been marked resolved."
            : "Your feedback has been logged and routed to the right team.",
          icon: "message",
          tone: resolved ? "success" : "info",
          badge: resolved ? "Resolved" : "Received",
          facts: facts([
            ["Reference", d.reference],
            ["Type", d.type],
            ["Updated", d.updatedAt],
          ]),
          primaryCta: { label: "View feedback", url: tenantPath(input.slug, "/feedback") },
        },
      };
    }

    case "tenant.alert.critical":
      return {
        subject: "Critical workspace alert",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Operations · Critical alert",
          heading: "A critical alert needs review",
          intro: "An operational alert was raised in your workspace. Review it in the app.",
          icon: "alert",
          tone: "critical",
          badge: "Critical",
          facts: facts([
            ["Alert", d.alertType],
            ["Raised at", d.raisedAt],
            ["Area", d.area],
          ]),
          primaryCta: { label: "Review alert", url: tenantPath(input.slug, "/system-health") },
          note: "Operational alerts never contain patient clinical details.",
        },
      };

    case "tenant.broadcast.published":
      return {
        subject: "New workspace announcement",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Announcements",
          heading: "There's a new announcement",
          intro: `Your administrator published an announcement in ${input.tenantName || "your workspace"}.`,
          icon: "message",
          tone: "info",
          facts: facts([
            ["Published", d.publishedAt],
            ["Audience", d.audience],
          ]),
          primaryCta: { label: "Read announcement", url: tenantPath(input.slug, "/broadcasts") },
        },
      };

    case "tenant.audit.export.ready":
      return {
        subject: "Your audit export is ready",
        model: {
          ...common,
          event: input.event,
          eyebrow: "Audit",
          heading: "Your export is ready",
          intro: "The audit export you requested is available to download in the workspace.",
          icon: "security",
          tone: "info",
          facts: facts([
            ["Requested by", d.requestedBy],
            ["Generated", d.generatedAt],
            ["Format", d.format],
          ]),
          primaryCta: { label: "Open audit logs", url: tenantPath(input.slug, "/compliance/audit") },
          note: "Download links require an authenticated session with audit permissions.",
        },
      };

    case "tenant.purge.scheduled":
      return {
        subject: `Workspace archive scheduled: ${input.tenantName || input.slug || "workspace"}`,
        model: {
          ...common,
          event: input.event,
          eyebrow: "Workspace lifecycle",
          heading: "Workspace archive scheduled",
          intro: "Your Joan workspace is scheduled for permanent removal. This notice contains workspace metadata only.",
          icon: "alert",
          tone: "warning",
          badge: "Action required",
          facts: facts([
            ["Workspace", input.tenantName],
            ["Workspace ID", input.slug],
            ["Scheduled removal", d.purgeDate],
            ["Support", d.supportContact],
          ]),
          steps: EVENT_GUIDANCE[input.event].steps,
          primaryCta: { label: "Open workspace", url: tenantPath(input.slug, "/") },
          note: EVENT_GUIDANCE[input.event].note,
        },
      };

    case "tenant.purge.completed":
      return {
        subject: `Workspace archived: ${input.tenantName || input.slug || "workspace"}`,
        model: {
          ...common,
          event: input.event,
          eyebrow: "Workspace lifecycle",
          heading: "Workspace removal complete",
          intro: "The archived Joan workspace has been permanently removed from the platform.",
          icon: "security",
          tone: "info",
          facts: facts([
            ["Workspace", input.tenantName],
            ["Workspace ID", input.slug],
            ["Removed", d.purgeDate],
            ["Support", d.supportContact],
          ]),
          steps: EVENT_GUIDANCE[input.event].steps,
          primaryCta: { label: "Contact support", url: `${appUrl()}/support` },
          note: EVENT_GUIDANCE[input.event].note,
        },
      };
  }
}
