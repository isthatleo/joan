# Resend lifecycle automations

Joan sends all time-sensitive transactional email directly through `lib/email/notify.ts`. Resend Automations are an optional advisory layer for delayed check-ins and payment reminders. They never grant access, never carry PHI, and never replace the direct provisioning or invoice emails.

## What is implemented

- Allowlisted custom events:
  - `joan.workspace.provisioned`
  - `joan.workspace.activated`
  - `joan.invoice.created`
  - `joan.invoice.paid`
- Allowlisted flat payload schemas. Unknown keys, objects, free text, credentials and patient data are dropped. Strings are bounded to 200 characters.
- Zyraos-style published templates using the same accent bar, masthead, sections, definition lists, bullet lists, composition notes and plain-text builder as the transactional mail.
- Three enabled automations:
  - workspace check-in two days after provisioning, skipped when activation is observed within five days;
  - workspace activation nudge five days after provisioning;
  - open-invoice reminder three days after issue, skipped when the matching invoice is paid within seven days.
- All automation templates use the display name `Joan HealthCare`. The invoice reminder uses `Joan HealthCare <billing@joanhealth.tech>`.

## Setup

The API key needs access to events, templates and automations. Set `RESEND_API_KEY` in the environment where the setup job runs. Do not edit `.env` manually; add it to Vercel or export it for the one-off job.

```bash
npm run email:automations
```

The command is idempotent: existing events and automations are left in place, existing templates are skipped. To republish the bundled template content:

```bash
npm run email:automations -- --overwrite-templates
```

It prints a structured summary with `created`, `exists` or `failed` for every resource and exits non-zero if anything failed.

## Resend AI prompt

If you prefer to build the same setup in the Resend dashboard, paste this into Resend AI:

```text
Create a Resend Automations setup for Joan HealthCare on the verified domain joanhealth.tech.

Create these custom events with flat, primitive payloads only:
1. joan.workspace.provisioned — workspaceName, workspaceSlug, planName, adminEmail, provisionedAt
2. joan.workspace.activated — workspaceName, workspaceSlug, activatedAt
3. joan.invoice.created — workspaceName, invoiceNumber, amount, currency, dueDate, createdAt, billingEmail
4. joan.invoice.paid — workspaceName, invoiceNumber, amount, currency, paidAt, billingEmail

Publish four Zyraos-style HTML email templates (accent bar, masthead, hero, sections, stat tiles, definition lists, data table, system metadata, footer, bulletproof CTA button) plus a structured plain-text version for each:
1. Workspace check-in — from "Joan HealthCare" <no-reply@joanhealth.tech>
2. Workspace activation nudge — from "Joan HealthCare" <no-reply@joanhealth.tech>
3. Open invoice reminder — from "Joan HealthCare" <billing@joanhealth.tech>
4. Invoice paid confirmation — from "Joan HealthCare" <billing@joanhealth.tech>

Create three enabled automations:
1. Workspace check-in: trigger joan.workspace.provisioned, wait 2 days, skip if joan.workspace.activated with the same workspaceSlug arrives within 5 days.
2. Workspace activation nudge: trigger joan.workspace.provisioned, wait 5 days, skip if joan.workspace.activated with the same workspaceSlug has arrived.
3. Open invoice reminder: trigger joan.invoice.created, wait 3 days, skip if joan.invoice.paid with the same invoiceNumber arrives within 7 days.

Rules:
- These automations are advisory only. Never grant access, change account state, or replace the direct transactional provisioning/invoice emails.
- Never include PHI, patient identifiers, passwords, one-time codes, credentials, raw attachments, free-text message bodies, subjects, or headers.
- Use only the allowlisted fields above; drop unknown keys and trim strings to 200 characters.
- All links must point to https://joanhealth.tech or a *.joanhealth.tech tenant subdomain and must be HTTPS.
- Every visible sender display name must be exactly "Joan HealthCare".
- Reply-to for billing templates must be billing@joanhealth.tech.
```

## Where events are emitted

| Event | Source | Condition |
| --- | --- | --- |
| `joan.workspace.provisioned` | verified `tenant.provisioning.report` delivery | recipient is the verified workspace administrator |
| `joan.workspace.activated` | verified `/api/auth/bootstrap` session | role is `hospital_admin` or `admin` on a tenant branch |
| `joan.invoice.created` | verified invoice delivery | recipient is a verified hospital administrator |
| `joan.invoice.paid` | verified paid-invoice notification | recipient is a verified hospital administrator |

Emission happens only after the corresponding verified transactional send succeeds. A missing key or a provider error is advisory and is never surfaced to the end user.

## Live launch state

The two launch workspaces were provisioned and activated in production:

- `St. Mary’s General Hospital` (`st-marys-general-hospital`) produced the provisioning event from its verified provisioning report and the activation event from its verified `/api/auth/bootstrap` hospital-admin session.
- `Lakeside Regional Medical Center` (`lakeside-regional-medical-center`) produced the same two events under the same conditions.
- Both workspaces produced `joan.invoice.created` from their verified standalone billing statement. No `joan.invoice.paid` event has been emitted because no launch invoice has been paid.
- The three automations remain enabled. Resend shows 6 runs for the onboarding follow-up, 6 for the activation nudge and 5 for the open-invoice reminder after the launch and corrected-link retries.
- Resend application logs show `POST /events/send` returning `202` for all four allowlisted events. Sampled request bodies for `joan.workspace.provisioned`, `joan.workspace.activated` and `joan.invoice.created` contain only the allowlisted operational fields.

Every payload contains only the allowlisted operational fields. No temporary credentials, patient details, patient identifiers, message bodies, raw headers or attachments are sent to Resend Automations.

## Security notes

- `billing@joanhealth.tech` receiving and webhook signature handling are documented in `docs/resend-receiving.md`. Inbound mail is never authority for workspace or billing actions.
- No raw prompt, message body, subject, header, attachment, patient identifier or clinical value is logged by the automation layer.
- Automation payloads are safe operational metadata only: workspace name/slug, plan name, invoice number, amount, currency, due date and ISO timestamps.
- Super admins are never routed through tenant lifecycle automations.
