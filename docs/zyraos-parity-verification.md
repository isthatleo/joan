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

## Result: production smoke checks

Current production deployment: `dpl_FgAZR39unQ9dgGjEq1CKv4J6y6qU`.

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

## Still requires account access

- Resend Receiving MX/webhook setup and webhook signing secret.
- Resend Automations creation via `npm run email:automations` or the Resend dashboard.
- Live Resend log verification of the sender display name and invoice/provisioning templates.
- Live Neon console verification of branch metadata; no `NEON_API_KEY` is available in the local shell.
