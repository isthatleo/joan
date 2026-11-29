import test from "node:test";
import assert from "node:assert/strict";

import {
  WORKFLOW_EVENTS,
  buildWorkflowEmail,
  workflowEventAllowsScope,
  workflowEventScope,
  type WorkflowEvent,
} from "@/lib/email/catalog";
import { EMAIL_ICON_FILES } from "@/lib/email/model";
import { buildMedicalEmailText, renderMedicalEmail } from "@/lib/email/render";
import { sanitizeTags } from "@/lib/email/send-email";

const sampleData: Record<string, string | number> = {
  plan: "Growth Practice",
  invoiceNumber: "INV-2041",
  amount: "$240.00",
  dueDate: "2026-12-01",
  date: "2026-12-04",
  time: "09:30",
  department: "Cardiology",
  reference: "E2E-001",
  reportName: "Monthly activity",
  requestedBy: "Admin User",
  adminEmail: "admin@joane2e.test",
  stage: "billing",
  runId: "run-2041",
  currentPlan: "Starter Clinic",
  requestedPlan: "Growth Practice",
  eventType: "platform.settings.updated",
  occurredAt: "2026-11-29T10:00:00Z",
  topic: "Billing question",
  priority: "High",
  receivedAt: "2026-11-29T09:00:00Z",
  role: "hospital_admin",
  supportEmail: "support@joan.health",
  portal: "patient",
  readyAt: "2026-11-28T09:00:00Z",
  addedBy: "Admin User",
  changedBy: "Admin User",
  effectiveAt: "2026-11-29T08:00:00Z",
  requestedAt: "2026-11-29T08:30:00Z",
  expiresIn: "30 minutes",
  changedAt: "2026-11-29T08:45:00Z",
  enabledAt: "2026-11-29T09:00:00Z",
  device: "Chrome on macOS",
  location: "Lagos, Nigeria",
  waitTime: "8 minutes",
  filedAt: "2026-11-28T14:00:00Z",
  issuedAt: "2026-11-28T15:00:00Z",
  decision: "approved",
  updatedAt: "2026-11-29T09:30:00Z",
  used: "812",
  limit: "1000",
  type: "Appointment",
  alertType: "Queue delay",
  raisedAt: "2026-11-29T11:00:00Z",
  area: "Outpatients",
  publishedAt: "2026-11-29T07:00:00Z",
  audience: "All patients",
  format: "CSV",
  workspaceSlug: "joan-e2e",
  purgeDate: "2026-12-30",
  supportContact: "support@joanhealth.tech",
};

/** Every event must surface the facts its call site is expected to supply. */
const REQUIRED_FACTS: Record<WorkflowEvent, string[]> = {
  "platform.provisioning.started": ["Growth Practice", "Admin User"],
  "platform.provisioning.ready": ["Growth Practice", "admin@joane2e.test"],
  "platform.provisioning.failed": ["billing", "run-2041"],
  "platform.upgrade_request": ["Starter Clinic", "Growth Practice", "Admin User"],
  "platform.invoice.created": ["INV-2041", "$240.00", "2026-12-01"],
  "platform.invoice.paid": ["INV-2041", "$240.00", "2026-12-01"],
  "platform.invoice.overdue": ["INV-2041", "$240.00", "2026-12-01"],
  "platform.security_alert": ["platform.settings.updated", "2026-11-29T10:00:00Z"],
  "platform.feedback.received": ["E2E-001", "Billing question", "High", "2026-11-29T09:00:00Z"],
  "tenant.provisioning.report": ["INV-2041", "Growth Practice", "admin@joane2e.test"],
  "tenant.welcome": ["hospital_admin", "support@joan.health"],
  "tenant.portal_access.ready": ["patient", "2026-11-29T09:30:00Z"],
  "tenant.user.added": ["hospital_admin", "Admin User"],
  "tenant.user.role_changed": ["hospital_admin", "Admin User"],
  "tenant.user.deactivated": ["Admin User"],
  "tenant.password_reset_requested": ["2026-11-29T08:30:00Z", "30 minutes"],
  "tenant.password_changed": ["2026-11-29T08:45:00Z"],
  "tenant.two_factor_enabled": ["2026-11-29T09:00:00Z"],
  "tenant.security.login_alert": ["2026-11-29T10:00:00Z", "Chrome on macOS", "Lagos, Nigeria"],
  "tenant.appointment.booked": ["2026-12-04", "09:30", "Cardiology", "E2E-001"],
  "tenant.appointment.rescheduled": ["2026-12-04", "09:30", "Cardiology", "E2E-001"],
  "tenant.appointment.cancelled": ["2026-12-04", "09:30", "Cardiology", "E2E-001"],
  "tenant.appointment.reminder": ["2026-12-04", "09:30", "Cardiology", "E2E-001"],
  "tenant.checkin.confirmed": ["E2E-001", "Cardiology", "8 minutes"],
  "tenant.queue.called": ["E2E-001", "Cardiology", "8 minutes"],
  "tenant.lab.result.ready": ["2026-11-28T14:00:00Z", "E2E-001", "Admin User"],
  "tenant.prescription.issued": ["2026-11-28T15:00:00Z", "E2E-001"],
  "tenant.refill.requested": ["E2E-001", "2026-11-29T09:30:00Z"],
  "tenant.refill.decision": ["E2E-001", "2026-11-29T09:30:00Z", "approved"],
  "tenant.invoice.created": ["INV-2041", "$240.00", "2026-12-01", "E2E-001"],
  "tenant.invoice.overdue": ["INV-2041", "$240.00", "2026-12-01", "E2E-001"],
  "tenant.payment.received": ["INV-2041", "$240.00", "2026-12-01", "E2E-001"],
  "tenant.payment.failed": ["INV-2041", "$240.00", "2026-12-01", "E2E-001"],
  "tenant.plan.limit.warning": ["812", "1000", "Growth Practice"],
  "tenant.report.ready": ["Monthly activity", "Admin User"],
  "tenant.feedback.received": ["E2E-001", "Appointment", "2026-11-29T09:30:00Z"],
  "tenant.feedback.resolved": ["E2E-001", "Appointment", "2026-11-29T09:30:00Z"],
  "tenant.alert.critical": ["Queue delay", "2026-11-29T11:00:00Z", "Outpatients"],
  "tenant.broadcast.published": ["2026-11-29T07:00:00Z", "All patients"],
  "tenant.audit.export.ready": ["Admin User", "CSV"],
  "tenant.purge.scheduled": ["Joan E2E Test Hospital", "joan-e2e", "2026-12-30", "support@joanhealth.tech"],
  "tenant.purge.completed": ["Joan E2E Test Hospital", "joan-e2e", "2026-12-30", "support@joanhealth.tech"],
};

test("the template audit covers every catalog event", () => {
  assert.deepEqual(Object.keys(REQUIRED_FACTS).sort(), [...WORKFLOW_EVENTS].sort());
});

test("platform events are scoped to admins and cannot be routed to tenants", () => {
  for (const event of WORKFLOW_EVENTS) {
    const scope = workflowEventScope(event);
    if (event.startsWith("platform.invoice.")) {
      assert.equal(scope, "platform-invoice");
      assert.equal(workflowEventAllowsScope(event, "platform"), true);
      assert.equal(workflowEventAllowsScope(event, "tenant"), true);
    } else if (event.startsWith("platform.")) {
      assert.equal(scope, "platform");
      assert.equal(workflowEventAllowsScope(event, "platform"), true);
      assert.equal(workflowEventAllowsScope(event, "tenant"), false);
    } else {
      assert.equal(scope, "tenant");
      assert.equal(workflowEventAllowsScope(event, "tenant"), true);
      assert.equal(workflowEventAllowsScope(event, "platform"), false);
    }
  }
});

test("every workflow event renders a complete premium email", () => {
  for (const event of WORKFLOW_EVENTS) {
    const built = buildWorkflowEmail({
      event,
      recipientName: "Joan Tester",
      tenantName: "Joan E2E Test Hospital",
      slug: "joan-e2e",
      data: sampleData,
    });
    const { model } = built;
    const html = renderMedicalEmail(model);
    const text = buildMedicalEmailText(model);

    assert.ok(built.subject.length > 8, `${event} needs a subject`);
    assert.ok(built.subject.length <= 250, `${event} subject exceeds the transport limit`);
    assert.match(html, /^<!DOCTYPE html>[\s\S]*<html[\s>]/, `${event} must render a full HTML document`);
    assert.match(html, /class="joan-preheader"/, `${event} needs a hidden preheader`);
    assert.match(html, /\/email\/joan-wordmark\.png/, `${event} must use the Joan wordmark`);
    assert.match(html, /\/email\/hero-pulse\.png/, `${event} must use the hero artwork`);
    assert.match(html, /https?:\/\//, `${event} must use absolute asset URLs`);
    assert.ok(!html.includes("undefined"), `${event} must not render undefined values`);

    assert.ok(model.eyebrow.trim().length > 3, `${event} needs an eyebrow`);
    assert.ok(model.heading.trim().length > 3, `${event} needs a heading`);
    assert.ok(model.intro.trim().length > 20, `${event} needs an explanatory intro`);
    assert.ok(["info", "success", "warning", "critical"].includes(model.tone), `${event} needs a valid tone`);
    assert.ok(EMAIL_ICON_FILES[model.icon], `${event} needs a medical icon`);
    assert.ok((model.facts?.length || 0) >= 1, `${event} needs at least one fact`);
    assert.ok((model.steps?.length || 0) >= 1, `${event} needs explicit next steps`);
    assert.ok((model.note || "").trim().length > 10, `${event} needs a security or privacy note`);
    assert.match(model.primaryCta?.url || "", /^https?:\/\//, `${event} needs an app-linked CTA`);

    assert.match(html, /What happens next/, `${event} HTML must explain next steps`);
    assert.match(html, /Need help\?/, `${event} HTML must include support details`);
    assert.match(text, /JOAN HEALTHCARE/, `${event} needs a plain-text companion`);
    assert.match(text, /Joan Tester/, `${event} must greet the recipient`);
    assert.match(text, /Details/, `${event} text must include the facts block`);
    assert.match(text, /What happens next/, `${event} text must include the next steps`);
    assert.match(text, /Note:/, `${event} text must include the security note`);

    for (const value of REQUIRED_FACTS[event]) {
      assert.ok(html.includes(value), `${event} HTML is missing required fact "${value}"`);
      assert.ok(text.includes(value), `${event} text is missing required fact "${value}"`);
    }
  }
});

test("workflow templates never echo PHI, credentials or free-text payloads", () => {
  const secrets = {
    patientName: "Sensitive Patient Name",
    diagnosis: "Sensitive clinical detail",
    clinicalNote: "Sensitive note text",
    temporaryPassword: "Temp-Pass-999",
    password: "PlaintextPassword",
    otp: "123456",
    note: "Sensitive free-text note",
    detail: "Sensitive failure detail",
  };

  for (const event of WORKFLOW_EVENTS) {
    const built = buildWorkflowEmail({
      event,
      recipientName: "Joan Tester",
      tenantName: "Joan E2E Test Hospital",
      slug: "joan-e2e",
      data: { ...sampleData, ...secrets },
    });
    const html = renderMedicalEmail(built.model);
    const text = buildMedicalEmailText(built.model);

    for (const secret of Object.values(secrets)) {
      assert.ok(!built.subject.includes(secret), `${event} subject leaked "${secret}"`);
      assert.ok(!html.includes(secret), `${event} HTML leaked "${secret}"`);
      assert.ok(!text.includes(secret), `${event} text leaked "${secret}"`);
    }
  }
});

test("hostile user-influenced fields are escaped and cannot inject markup", () => {
  const xss = `<script>alert(1)</script><img src=x onerror="alert(2)">`;
  const built = buildWorkflowEmail({
    event: "platform.invoice.created",
    recipientName: "Joan Tester",
    tenantName: `Joan ${xss} Hospital`,
    slug: "joan-e2e",
    data: { ...sampleData, plan: xss, invoiceNumber: xss },
  });
  const html = renderMedicalEmail(built.model);

  assert.equal(html.includes("<script>"), false);
  assert.equal(html.includes("<img src=x"), false);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;img src=x/);
});

test("data-driven CTA links cannot use executable schemes", () => {
  for (const event of ["tenant.password_reset_requested", "tenant.portal_access.ready"] as WorkflowEvent[]) {
    const built = buildWorkflowEmail({
      event,
      recipientName: "Joan Tester",
      tenantName: "Joan E2E Test Hospital",
      slug: "joan-e2e",
      data: { ...sampleData, loginUrl: "javascript:alert(1)" },
    });
    const html = renderMedicalEmail(built.model);
    assert.equal(html.includes("javascript:"), false, `${event} emitted an executable CTA`);
  }
});

test("provider tags are normalized to the Resend-safe alphabet", () => {
  const tags = sanitizeTags([
    { name: "event", value: "tenant.welcome" },
    { name: "tenant id", value: "8ac9d65d-97c7-456b-a7e7-2a1f9b6979b2" },
    { name: "scope", value: "tenant" },
  ]);

  assert.deepEqual(tags, [
    { name: "event", value: "tenant_welcome" },
    { name: "tenant_id", value: "8ac9d65d-97c7-456b-a7e7-2a1f9b6979b2" },
    { name: "scope", value: "tenant" },
  ]);
  for (const tag of tags || []) {
    assert.match(tag.name, /^[A-Za-z0-9_-]+$/);
    assert.match(tag.value, /^[A-Za-z0-9_-]+$/);
  }
});
