import assert from "node:assert/strict";
import test from "node:test";

import {
  BILLING_FROM_EMAIL,
  brandedFrom,
  isBillingEvent,
  JOAN_SENDER_NAME,
} from "../lib/email/sender";

test("all outbound mail uses the Joan HealthCare display name", () => {
  assert.equal(brandedFrom("no-reply@joanhealth.tech"), `${JOAN_SENDER_NAME} <no-reply@joanhealth.tech>`);
  assert.equal(brandedFrom("Joan <no-reply@joanhealth.tech>"), `${JOAN_SENDER_NAME} <no-reply@joanhealth.tech>`);
  assert.equal(brandedFrom(BILLING_FROM_EMAIL), `${JOAN_SENDER_NAME} <billing@joanhealth.tech>`);
});

test("billing events are identified for the billing sender override", () => {
  assert.equal(BILLING_FROM_EMAIL, "billing@joanhealth.tech");
  assert.equal(isBillingEvent({ templateName: "platform.invoice.created" }), true);
  assert.equal(isBillingEvent({ templateName: "platform.invoice.paid" }), true);
  assert.equal(isBillingEvent({ templateName: "platform.invoice.overdue" }), true);
  assert.equal(
    isBillingEvent({ tags: [{ name: "event", value: "tenant.invoice.created" }] }),
    true,
  );
  assert.equal(isBillingEvent({ templateName: "tenant.welcome" }), false);
  assert.equal(isBillingEvent({ templateName: "tenant.provisioning.report" }), false);
});
