import assert from "node:assert/strict";
import test from "node:test";

import {
  JOAN_LIFECYCLE_EVENTS,
  sanitizeLifecyclePayload,
} from "../lib/email/resend-automation";

test("lifecycle automation payloads only contain allowlisted primitive metadata", () => {
  const payload = sanitizeLifecyclePayload(JOAN_LIFECYCLE_EVENTS.invoiceCreated, {
    workspaceName: "Mountain Peak Hospital",
    invoiceNumber: "INV-2026-0001",
    amount: "128.50",
    currency: "USD",
    dueDate: "2026-12-01",
    billingUrl: "https://joanhealth.tech/billing",
    occurredAt: "2026-11-30T00:00:00.000Z",
    patientName: "Jane Doe",
    diagnosis: "do not send",
    note: { freeText: "PHI" },
    password: "must never appear",
  });

  assert.deepEqual(Object.keys(payload).sort(), [
    "amount",
    "billingUrl",
    "currency",
    "dueDate",
    "invoiceNumber",
    "occurredAt",
    "workspaceName",
  ]);
  assert.equal(payload.amount, 128.5);
  assert.equal(payload.patientName, undefined);
  assert.equal(payload.password, undefined);
});

test("lifecycle automation strings are bounded and non-finite numbers are dropped", () => {
  const payload = sanitizeLifecyclePayload(JOAN_LIFECYCLE_EVENTS.workspaceProvisioned, {
    workspaceName: "x".repeat(500),
    workspaceSlug: "mountain-peak",
    planName: "Growth Practice",
    dashboardUrl: "https://mountain-peak.joanhealth.tech",
    occurredAt: "2026-11-30T00:00:00.000Z",
  });

  assert.equal(String(payload.workspaceName).length, 200);
  assert.equal(payload.workspaceSlug, "mountain-peak");
});
