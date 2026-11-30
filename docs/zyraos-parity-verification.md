# Zyraos provisioning parity verification

Verified 2026-11-30 against Zyraos commit `920cab251d02d2824c48f73360aeff686a9645a6`.

## Method

The Zyraos source was cloned from `https://github.com/isthatleo/zyraos.git` and compared directly with Joan’s active implementation. The files checked were:

- Zyraos: `lib/tenant-database-provisioning.ts`, `lib/tenant-schema-clone.ts`, `lib/provisioning-delivery.ts`, `lib/provisioning-pricing.ts`
- Joan: `lib/tenant-db/provision.ts`, `lib/tenant-db/schema-clone.ts`, `lib/email/notify.ts`, `lib/platform-billing.ts`, `lib/provisioning-pricing.ts`, `app/api/tenants/provision/route.ts`

## Result: branch lifecycle

Joan follows the same Neon lifecycle as Zyraos:

1. Create a normal Neon branch:

   ```json
   {
     "branch": {
       "name": "tenant-<slug>",
       "parent_id": "<optional configured parent branch>"
     },
     "endpoints": [{ "type": "read_write" }]
   }
   ```

   `parent_id` is only included when `TENANT_NEON_PARENT_BRANCH_ID` or `NEON_BRANCH_ID` is configured. There is no `init_source`, `parent_lsn`, `parent_timestamp`, annotation, note, tag or label.

2. Poll `GET /projects/{projectId}/operations/{id}` every `1500ms`, with a `60000ms` deadline. Terminal states are `finished`, `succeeded`, `completed`; failure states are `failed`, `error`, `cancelled`, `canceled`.

3. Request the branch admin URI from `GET /projects/{projectId}/connection_uri?branch_id=...&database_name=...&role_name=...&pooled=...` with optional `endpoint_id`. This URI is admin-only.

4. Open that inherited admin database, create a dedicated `tenant_<slug>` database, and clone the live `public` schema into it.

5. Store and use only the `tenant_<slug>` connection URL for tenant data. The inherited `neondb` is never handed to tenant code.

## Result: schema clone

The schema clone is the same tiered DDL copy as Zyraos:

- tables
- primary keys
- unique/check constraints
- foreign keys
- indexes

Statements run concurrently within each tier. `already exists` and `multiple primary keys` errors are ignored so a branch that inherited a pre-built tenant database remains safe. No row data is copied.

Joan adds hardening around the same core: `server-only`, no provider response bodies in errors, encrypted metadata, fail-closed metadata resolution, branch cleanup on provisioning failure, and purge/drop guards that refuse to touch the shared platform database.

## Result: provisioning workflow

Joan keeps the Zyraos delivery order:

1. provisioning report
2. access/account notice
3. optional internal support copy
4. optional SMS
5. webhook

The subscription invoice is sent separately as its own billing document.

Deliberate Joan-specific differences:

- The access notice is credential-free. No password, one-time code, credential fact, PHI or patient identifier is sent in email.
- Better Auth identity rows stay on the platform branch; app users live on the tenant branch and are linked only by verified session email.
- Tenant context is signed, HTTP-only, expiry-bound, and used only for branch routing. It is never treated as authorization.
- SMS is not enabled in the Joan path; the hook remains available if explicitly configured.

## Result: pricing

The live public pricing endpoint confirms the six-plan catalog with mandatory setup amounts and all three access intervals:

| Plan | Setup | Monthly | Annual | Perpetual |
| --- | ---: | ---: | ---: | ---: |
| Starter Clinic | 1500.00 | 99.00 | 990.00 | 3900.00 |
| Growth Practice | 4000.00 | 249.00 | 2490.00 | 9900.00 |
| Regional Hospital | 7500.00 | 599.00 | 5990.00 | 23900.00 |
| Enterprise Network | 10000.00 | 1299.00 | 12990.00 | 51900.00 |
| Teaching Hospital | 12000.00 | 1799.00 | 17990.00 | 32900.00 |
| National Health System | 25000.00 | 3499.00 | 34990.00 | 139900.00 |

## Result: commercial metadata and lifecycle parity

The remaining parity gaps from the first audit are now implemented in Joan’s platform registry:

- DPA acceptance and plan/module entitlement checks run server-side before a branch is created.
- Authoritative `tenant_modules` rows are written at provisioning; registry metadata remains a compatibility fallback only.
- The server-side module gate maps coarse Joan plan keys (`patients`, `laboratory`, `broadcasts`) to the Zyraos portal keys (`patientPortal`, `guardians`, `lab`, `messaging`).
- Provisioning grants both `hospital_admin` and `owner` roles and records the `Administration` department and role IDs in tenant metadata.
- Provisioning webhooks are HTTPS-only, domain-allowlisted, HMAC-signed, and derived from configurable platform settings.
- Audit inserts persist request IP and user agent alongside sanitized metadata.
- An agreement, quote snapshot, published document/version/event, signatory, and subscription are created before the two invoices; their identifiers are attached to invoice metadata and the billing statement.
- Purge workers dispatch 30-day, 14-day, and 24-hour notices with dedupe keys written only after successful sends; confirmation recipients are captured before deletion.

Because the platform registry uses `drizzle-orm/neon-http`, these writes use idempotent DDL plus best-effort compensation cleanup rather than a session transaction.

## Result: dashboard and page design

Joan’s authenticated UI now uses the Zyraos stationery vocabulary while keeping Joan’s tenant routing, branding overrides and authorization model:

- Cool neutral page surfaces, warm orange accent, hairline borders, 14px radii and restrained shadows in `app/globals.css`.
- Shared `PageHeader`, `StatCard` and `SectionCard` primitives use compact uppercase labels, tabular figures, gradient-tinted card surfaces and the thin accent rule seen in the Zyraos dashboard and mail system.
- New `components/zyraos-dashboard.tsx` adds `DashboardMasthead`, `DashboardDefinitionList` and `DashboardQuickAction`, using monospaced system metadata and definition-list rows rather than school/auth wording.
- The hospital control tower and platform command center use the masthead treatment with workspace/snapshot metadata. No student, school, Roxanne or credential language is introduced.

Tenant branding still overrides the semantic `--primary` tokens, so each hospital’s configured colors continue to win over the platform default.

## Result: platform tenant-registry routing

The exact platform route `/api/tenants/[slug]` is now explicitly platform-scoped in `proxy.ts`. The slug in that path identifies the registry row being administered; it is not a request-scoped tenant branch hint. This prevents archive, force-purge and suspension operations from reading or deleting the `tenants` registry table from the wrong Neon branch.

## Result: production smoke checks

Production deployment in this verification round: `FEU7DgHcjDx4j3NL2sAdQtb9sLat` (commit `46df71d`).

- `https://joanhealth.tech/login` → 404
- `https://joanhealth.tech/master` → 200
- `https://joan-e2e.joanhealth.tech/login` → 200
- `https://joan-email-preview-hospital.joanhealth.tech/login` → 200
- `https://joanhealth.tech/api/public/pricing` → 200

Authenticated `joan-e2e` checks:

- `/api/patients` → 200
- `/api/appointments` → 200
- `/api/pharmacy/settings` → 200
- `/api/pharmacy/quality` → 200
- `/api/permissions` → 200
- `/api/roles` → 200
- `/api/tenants/joan-e2e/invoices` → 200
- `/api/tenant/joan-e2e/system/metrics` → 200

## Verified account configuration

- Resend domain `joanhealth.tech` is verified; receiving is enabled with MX `@` → `receive-euw1.forge.rmta.net` priority `10`.
- Resend webhook `606a0626-99be-4336-8011-3d714223355e` is enabled for `email.received` at `https://joanhealth.tech/api/resend/email-received`.
- Resend lifecycle events, three templates, and three automations are live; the temporary setup API keys were deleted.
- `RESEND_RECEIVING_WEBHOOK_SECRET` is configured in Vercel Production only.
- The old Vercel Protection Bypass secret was revoked.

## Result: live billing and inbound verification

- Public contact send after deployment returned `201` with `emailDelivered: true`; Resend shows `Joan HealthCare <no-reply@joanhealth.tech>`.
- A verified platform invoice send from the admin billing transition produced Resend message `01a229c3-89b8-796c-9175-430d8c0c1b7e`. Resend and the tenant email log both show `Joan HealthCare <billing@joanhealth.tech>`. The verification invoice and its notification/audit rows were removed afterwards.
- The invoice automation template shows From `Joan HealthCare <billing@joanhealth.tech>` and Reply-To `billing@joanhealth.tech`; the three lifecycle automations are enabled with `0` runs, so advisory automation delivery has not yet been exercised.
- A signed `email.received` event addressed to `billing@joanhealth.tech` was POSTed to `/api/resend/email-received` with the live webhook signing secret. The first request returned `{"ok":true}`; the identical second request returned `{"ok":true,"deduped":true}`.
- The resulting audit row contained only metadata: email id, short hashes of sender/message id, recipient count, attachment counts, subject length, and received timestamp. No body, headers, attachments, credentials, or PHI were stored. The test audit row was removed after verification.

## Still requires account access

- Live Neon console verification of branch metadata; no `NEON_API_KEY` is available in the local shell.
- A fresh provisioning run is needed before authoritative `tenant_modules` rows exist in production; the existing E2E tenant still uses registry metadata/defaults, and no reachable API path maps to the default-disabled `emergency` or `telemedicine` modules.
- Live provisioning-report, onboarding-invoice, and subscription-invoice messages have not yet been triggered under this deployment; their templates and automation configuration were verified in Resend.
