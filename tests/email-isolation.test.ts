import test from "node:test";
import assert from "node:assert/strict";

import { workflowEventAllowsScope, workflowEventScope } from "@/lib/email/catalog";
import { verifyTenantRecipientCandidates } from "@/lib/email/notify";

const tenantAAAdmin = {
  id: "tenant-a-admin",
  tenantId: "tenant-a",
  email: "admin@tenanta.test",
  fullName: "Tenant A Admin",
  isActive: true,
  deletedAt: null,
};

const tenantBAdmin = {
  id: "tenant-b-admin",
  tenantId: "tenant-b",
  email: "admin@tenantb.test",
  fullName: "Tenant B Admin",
  isActive: true,
  deletedAt: null,
};

test("a recipient that only exists on another tenant branch is rejected", () => {
  const result = verifyTenantRecipientCandidates({
    // Sending from tenant A's branch, but the only matching row belongs to B.
    email: tenantBAdmin.email,
    tenantId: "tenant-a",
    userCandidates: [tenantAAAdmin, tenantBAdmin],
    allowRegistryContact: true,
    registryContactEmail: "admin@tenanta.test",
  });
  assert.equal(result, null);
});

test("duplicate or inactive identities fail closed", () => {
  const duplicate = verifyTenantRecipientCandidates({
    email: tenantAAAdmin.email,
    userCandidates: [tenantAAAdmin, { ...tenantAAAdmin, id: "duplicate" }],
  });
  assert.equal(duplicate, null);

  const inactive = verifyTenantRecipientCandidates({
    email: tenantAAAdmin.email,
    userCandidates: [{ ...tenantAAAdmin, isActive: false }],
  });
  assert.equal(inactive, null);

  const deleted = verifyTenantRecipientCandidates({
    email: tenantAAAdmin.email,
    userCandidates: [{ ...tenantAAAdmin, deletedAt: new Date() }],
  });
  assert.equal(deleted, null);

  const explicitlyAllowed = verifyTenantRecipientCandidates({
    email: tenantAAAdmin.email,
    userCandidates: [{ ...tenantAAAdmin, isActive: false }],
    allowInactive: true,
  });
  assert.ok(explicitlyAllowed);
});

test("an explicit user id must match the verified branch identity", () => {
  const result = verifyTenantRecipientCandidates({
    email: tenantAAAdmin.email,
    userCandidates: [tenantAAAdmin],
    userId: "some-other-user",
  });
  assert.equal(result, null);
});

test("patient recipients are verified on the tenant branch and never named", () => {
  const result = verifyTenantRecipientCandidates({
    email: "patient@example.test",
    patientCandidates: [{ email: "patient@example.test" }],
    allowPatient: true,
  });
  assert.ok(result);
  assert.equal(result?.email, "patient@example.test");
  assert.equal(result?.name, "there");

  const crossTenant = verifyTenantRecipientCandidates({
    email: "patient@example.test",
    patientCandidates: [],
    allowPatient: true,
  });
  assert.equal(crossTenant, null);
});

test("registry contact fallback requires explicit opt-in", () => {
  const denied = verifyTenantRecipientCandidates({
    email: "billing@tenanta.test",
    userCandidates: [],
    registryContactEmail: "billing@tenanta.test",
  });
  assert.equal(denied, null);

  const allowed = verifyTenantRecipientCandidates({
    email: "billing@tenanta.test",
    userCandidates: [],
    registryContactEmail: "billing@tenanta.test",
    allowRegistryContact: true,
  });
  assert.ok(allowed);
});

test("platform workflow events are internal-admin scoped", () => {
  assert.equal(workflowEventScope("platform.provisioning.ready"), "platform");
  assert.equal(workflowEventScope("platform.upgrade_request"), "platform");
  assert.equal(workflowEventAllowsScope("platform.provisioning.ready", "platform"), true);
  assert.equal(workflowEventAllowsScope("platform.provisioning.ready", "tenant"), false);
  assert.equal(workflowEventAllowsScope("platform.upgrade_request", "tenant"), false);
});

test("platform invoice events remain tenant-facing billing notices", () => {
  assert.equal(workflowEventScope("platform.invoice.created"), "platform-invoice");
  assert.equal(workflowEventAllowsScope("platform.invoice.created", "tenant"), true);
  assert.equal(workflowEventScope("tenant.invoice.created"), "tenant");
  assert.equal(workflowEventAllowsScope("tenant.invoice.created", "platform"), false);
});
