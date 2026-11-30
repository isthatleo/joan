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

When no platform webhook target is configured, the optional webhook channel is reported as `skipped` rather than as a failed handoff; all verified email channels remain authoritative. When a target is configured it must be HTTPS, domain-allowlisted and HMAC-signed. Tenant sign-in and contract-signature links are normalized to the portal root before paths are appended, so a caller that supplies a full `/login` URL cannot produce `/login/login` or `/login/billing/...`.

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
- New `components/zyraos-dashboard.tsx` adds `DashboardMasthead`, `DashboardDefinitionList` and `DashboardQuickAction`, using monospaced system metadata and definition-list rows rather than institutional or credential wording.
- The hospital control tower and platform command center use the masthead treatment with workspace/snapshot metadata. No student, institution, persona or credential language is introduced.

Tenant branding still overrides the semantic `--primary` tokens, so each hospital’s configured colors continue to win over the platform default.

## Result: platform tenant-registry routing

The exact platform route `/api/tenants/[slug]` is now explicitly platform-scoped in `proxy.ts`. The slug in that path identifies the registry row being administered; it is not a request-scoped tenant branch hint. This prevents archive, force-purge and suspension operations from reading or deleting the `tenants` registry table from the wrong Neon branch.

## Result: production smoke checks

Final launch deployment: commit `f4447e4` (following `8a851ec`, `6deba64`, `4d0fd94`, `ee56454`, `826be9d` and `ad6639a`).

- `https://joanhealth.tech/login` → 404
- `https://joanhealth.tech/master` → 200
- `https://joanhealth.tech/api/public/pricing` → 200
- `https://joanhealth.tech/branding/st-marys-general.svg` → 200 `image/svg+xml`
- `https://joanhealth.tech/branding/lakeside-regional.svg` → 200 `image/svg+xml`
- `https://st-marys-general-hospital.joanhealth.tech/login` → 200
- `https://lakeside-regional-medical-center.joanhealth.tech/login` → 200

Authenticated checks with each workspace’s own hospital-admin session:

| Check | St. Mary’s | Lakeside |
| --- | --- | --- |
| `/api/patients` | 200 | 200 |
| `/api/appointments` | 200 | 200 |
| `/api/pharmacy/settings` | 200 | 200 |
| `/api/permissions` | 200 | 200 |
| `/api/roles` | 200 | 200 |
| `/api/hospital/settings` | 200 | 200 |
| `/api/tenant/[slug]/billing/platform-invoices` | 200 | 200 |

Cross-workspace checks all returned `403`: St. Mary’s session against Lakeside settings and invoices, and Lakeside session against St. Mary’s settings. `/api/lab/dashboard` returned `403` for both hospital admins, which is expected because that route requires a lab technician context rather than a hospital-admin context.

## Result: launch workspaces

All earlier tenants (`joan-email-preview-hospital`, `joan-e2e`, `amad`) were hard-purged before launch; the registry was confirmed empty. The two live workspaces are:

| Workspace | Slug | Plan | Neon branch | Tenant database |
| --- | --- | --- | --- | --- |
| St. Mary’s General Hospital | `st-marys-general-hospital` | Regional Hospital, annual | `br-long-tooth-an5dv5dr` | `tenant_st_mary_s_general_hospital` |
| Lakeside Regional Medical Center | `lakeside-regional-medical-center` | Enterprise Network, annual | `br-little-surf-anznfhkd` | `tenant_lakeside_regional_medical_center` |

The generated St. Mary’s slug was normalized from `st-mary-s-general-hospital` to `st-marys-general-hospital` in the registry after provisioning; the Neon branch and dedicated database names retain their original provisioned identifiers.

Branding was applied through `/api/hospital/settings` after each administrator activated their verified session:

| Workspace | Primary | Accent | Logo |
| --- | --- | --- | --- |
| St. Mary’s | `#0F766E` | `#14B8A6` | `/branding/st-marys-general.svg` |
| Lakeside | `#1D4ED8` | `#3B82F6` | `/branding/lakeside-regional.svg` |

Authoritative `tenant_modules` rows were written for both workspaces. St. Mary’s has 12 enabled and 11 disabled module keys; Lakeside has 13 enabled and 11 disabled keys. The enabled sets include the coarse Joan keys and their Zyraos gate aliases. Disabled keys include `emergency`, `telemedicine`, `inpatient`, `inventory`, `queue`, `reports` and `vitals` where not purchased.

Platform invoices are separate from the tenant-branch patient invoices:

| Workspace | Setup invoice | Subscription invoice |
| --- | --- | --- |
| St. Mary’s | `SET-202611-C707C66B` — $7,500.00 | `SUB-202611-7D77441A` — $5,990.00/year |
| Lakeside | `SET-202611-A2B4833B` — $10,000.00 | `SUB-202611-EE428D53` — $12,990.00/year |

Both workspaces show all four invoices as `sent` through the tenant-scoped platform-invoice API.

## Verified account configuration

- Resend domain `joanhealth.tech` is verified; receiving is enabled with MX `@` → `receive-euw1.forge.rmta.net` priority `10`.
- Resend webhook `606a0626-99be-4336-8011-3d714223355e` is enabled for `email.received` at `https://joanhealth.tech/api/resend/email-received`.
- Resend lifecycle events, three templates, and three automations are live; the temporary setup API keys were deleted.
- `RESEND_RECEIVING_WEBHOOK_SECRET` is configured in Vercel Production only.
- The old Vercel Protection Bypass secret was revoked.
- No provisioning webhook target or signing secret is configured on the platform, so the advisory webhook channel is intentionally skipped.

## Result: live billing and inbound verification

- Public contact send after deployment returned `201` with `emailDelivered: true`; Resend shows `Joan HealthCare <no-reply@joanhealth.tech>`.
- A verified platform invoice send from the admin billing transition produced Resend message `01a229c3-89b8-796c-9175-430d8c0c1b7e`. Resend and the tenant email log both show `Joan HealthCare <billing@joanhealth.tech>`. The verification invoice and its notification/audit rows were removed afterwards.
- Launch provisioning delivered three messages per workspace: provisioning report, credential-free access notice, and the standalone invoice statement. All six are `sent` in the tenant email logs.
  - St. Mary’s: `01a229f4-abfe-7c1e-a8be-15adfcda5354`, `01a229f4-ac59-7bd3-959a-c7a6986069cd`, `01a229f4-ace3-769f-bd93-8fa0e6ee971e`.
  - Lakeside: `01a229f5-f273-79d4-a02b-312ae216c95e`, `01a229f5-f2cc-780e-9c0d-ee0ddd2d5491`, `01a229f5-f34f-794c-9153-5ab5e9853b72`.
- The invoice automation template shows From `Joan HealthCare <billing@joanhealth.tech>` and Reply-To `billing@joanhealth.tech`; the three lifecycle automations are enabled. Their delayed windows have not elapsed, so run counts may still be zero by design.
- A signed `email.received` event addressed to `billing@joanhealth.tech` was POSTed to `/api/resend/email-received` with the live webhook signing secret. The first request returned `{"ok":true}`; the identical second request returned `{"ok":true,"deduped":true}`.
- The resulting audit row contained only metadata: email id, short hashes of sender/message id, recipient count, attachment counts, subject length, and received timestamp. No body, headers, attachments, credentials, or PHI were stored. The test audit row was removed after verification.
- Resend email content was reviewed for sender identity and PHI-free copy. Temporary administrator credentials were delivered only in the provisioning response and were never included in email, logs or documentation.
- After the link-normalization fixes reached production, both provisioning reports were re-sent through the verified accountant email-activity retry path. Resend messages `01a22a16-8393-77c8-afbc-ecf10028731c` and `01a22a16-87ec-7c2f-82d9-bd90cf775d2b` show no `/login/login` in either HTML or plain text.
- Both invoice statements were re-sent with the corrected contract-link renderer. Resend messages `01a22a1f-1875-7be1-8038-18bc9d0435fa` and `01a22a1f-2507-7863-bfb5-91d504b54f74` contain neither `/login/login` nor `/login/billing`. Older stored metadata is normalized at render time, so later retries also produce canonical links.

## Remaining limitations

- The local shell still lacks `RESEND_API_KEY`, `NEON_API_KEY` and `BETTER_AUTH_SECRET`; direct local provider calls are not available. All live provider verification was performed through production APIs and the verified provider consoles.
