import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";

import {
  buildSignedProvisioningWebhook,
  validateProvisioningWebhookUrl,
} from "../lib/provisioning-webhook";
import { purgeNoticeStage } from "../lib/purge-notifications";
import { moduleKeyForApiPath, requiredModuleForRoles } from "../lib/tenant-module-gate";
import { isTenantModuleEnabled, normalizeTenantModules } from "../lib/tenant-modules";
import { WORKFLOW_EVENTS } from "../lib/email/catalog";
import { buildRichEmail } from "../lib/email/zyraos/templates";
import { portalRootUrl, tenantAppUrl } from "../lib/email/zyraos/context";

test("provisioning webhook targets require HTTPS and honor the domain allowlist", () => {
  assert.equal(validateProvisioningWebhookUrl("http://example.test/hook"), null);
  assert.equal(validateProvisioningWebhookUrl("https://evil.test/hook", ["joanhealth.tech"]), null);
  assert.equal(
    validateProvisioningWebhookUrl("https://hooks.joanhealth.tech/path", ["joanhealth.tech"]),
    "https://hooks.joanhealth.tech/path",
  );
});

test("provisioning webhook signatures cover the timestamp and body", () => {
  const secret = "test-signing-secret";
  const payload = {
    id: "run-1",
    event: "tenant.provisioned",
    payload: { tenant: { slug: "north-star" } },
  };
  const signed = buildSignedProvisioningWebhook(payload, secret);
  const timestamp = signed.headers["x-joan-timestamp"];
  const signature = signed.headers["x-joan-signature"].replace(/^sha256=/, "");
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${signed.body}`)
    .digest("hex");
  assert.equal(signature, expected);
  assert.equal(signed.headers["x-joan-event"], "tenant.provisioned");
});

test("purge notices map to the correct pre-purge windows", () => {
  const now = new Date("2026-11-30T00:00:00.000Z");
  const at = (days: number) => new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
  assert.equal(purgeNoticeStage(at(31), now), null);
  assert.equal(purgeNoticeStage(at(20), now), "30d");
  assert.equal(purgeNoticeStage(at(7), now), "14d");
  assert.equal(purgeNoticeStage(at(0.5), now), "24h");
  assert.equal(purgeNoticeStage(at(-1), now), null);
});

test("coarse plan module keys satisfy the Zyraos gate aliases", () => {
  const modules = normalizeTenantModules({
    patients: true,
    laboratory: true,
    broadcasts: true,
    pharmacy: false,
  });
  assert.equal(isTenantModuleEnabled(modules, "patientPortal"), true);
  assert.equal(isTenantModuleEnabled(modules, "guardians"), true);
  assert.equal(isTenantModuleEnabled(modules, "lab"), true);
  assert.equal(isTenantModuleEnabled(modules, "messaging"), true);
  assert.equal(isTenantModuleEnabled(modules, "pharmacy"), false);
});

test("server module gate resolves API paths and role requirements", () => {
  assert.equal(moduleKeyForApiPath("/api/tenant/north-star/pharmacy/settings"), "pharmacy");
  assert.equal(moduleKeyForApiPath("/api/guardian/child/123"), "guardians");
  assert.equal(moduleKeyForApiPath("/api/tenant/north-star/system/config"), null);
  assert.deepEqual(requiredModuleForRoles(["guardian", "hospital_admin"]), ["guardians"]);
  assert.ok(WORKFLOW_EVENTS.includes("tenant.purge.scheduled"));
  assert.ok(WORKFLOW_EVENTS.includes("tenant.purge.completed"));
});

test("portal roots are normalized before sign-in paths are appended", () => {
  assert.equal(
    portalRootUrl("https://north-star.joanhealth.tech/login"),
    "https://north-star.joanhealth.tech",
  );
  assert.equal(
    portalRootUrl("https://north-star.joanhealth.tech/"),
    "https://north-star.joanhealth.tech",
  );

  const rich = buildRichEmail({
    event: "tenant.provisioning.report",
    recipientName: "Admin User",
    tenantName: "North Star Hospital",
    slug: "north-star",
    data: {
      workspaceName: "North Star Hospital",
      workspaceSlug: "north-star",
      portalUrl: "https://north-star.joanhealth.tech/login",
      setupAmount: "1500.00",
      setupInvoiceNumber: "SET-2041",
      dueDate: "2026-12-14",
      administratorName: "Admin User",
      administratorEmail: "admin@north-star.test",
      planName: "Regional Hospital",
      departments: ["Emergency"],
      enabledModules: ["patients"],
      signUrl: "https://north-star.joanhealth.tech/login/billing/platform-invoices",
    },
  });

  assert.equal(
    tenantAppUrl("https://north-star.joanhealth.tech/login/billing/platform-invoices"),
    "https://north-star.joanhealth.tech/billing/platform-invoices",
  );
  assert.ok(rich, "provisioning reports must use the rich renderer");
  assert.ok(!rich.html.includes("/login/login"), "HTML must not duplicate the sign-in path");
  assert.ok(!rich.text.includes("/login/login"), "plain text must not duplicate the sign-in path");
  assert.ok(!rich.html.includes("/login/billing"), "HTML must not keep stale login-prefixed billing links");
  assert.ok(!rich.text.includes("/login/billing"), "plain text must not keep stale login-prefixed billing links");
  assert.match(rich.html, /https:\/\/north-star\.joanhealth\.tech\/login/);
  assert.match(rich.text, /https:\/\/north-star\.joanhealth\.tech\/login/);
});
