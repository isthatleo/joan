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

## Where events are emitted

| Event | Source | Condition |
| --- | --- | --- |
| `joan.workspace.provisioned` | verified `tenant.provisioning.report` delivery | recipient is the verified workspace administrator |
| `joan.workspace.activated` | verified `/api/auth/bootstrap` session | role is `hospital_admin` or `admin` on a tenant branch |
| `joan.invoice.created` | verified invoice delivery | recipient is a verified hospital administrator |
| `joan.invoice.paid` | verified paid-invoice notification | recipient is a verified hospital administrator |

Emission happens only after the corresponding verified transactional send succeeds. A missing key or a provider error is advisory and is never surfaced to the end user.

## Security notes

- `billing@joanhealth.tech` receiving and webhook signature handling are documented in `docs/resend-receiving.md`. Inbound mail is never authority for workspace or billing actions.
- No raw prompt, message body, subject, header, attachment, patient identifier or clinical value is logged by the automation layer.
- Automation payloads are safe operational metadata only: workspace name/slug, plan name, invoice number, amount, currency, due date and ISO timestamps.
- Super admins are never routed through tenant lifecycle automations.
