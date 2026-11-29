import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { z } from "zod";

import { getTenantAccess } from "@/lib/api/tenant-access";
import { platformDb } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { WORKFLOW_EVENTS, workflowEventScope } from "@/lib/email/catalog";
import {
  sendPlatformWorkflowEmail,
  sendTenantPatientWorkflowEmail,
  sendTenantUserWorkflowEmail,
  sendTenantWorkflowEmail,
} from "@/lib/email/notify";

function timingSafeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const workflowDataSchema = z.record(z.string(), z.union([z.string(), z.number()]));

/**
 * Internal callers may request a workflow email, but they may never supply raw
 * HTML, subjects, attachments or sender identity. Every send is rendered from
 * the central catalogue and recipient verification stays in lib/email/notify.
 */
const internalSendSchema = z
  .object({
    event: z.enum(WORKFLOW_EVENTS),
    to: z.string().email(),
    recipientName: z.string().trim().min(1).max(120).optional(),
    tenantId: z.string().uuid().optional(),
    tenantSlug: z.string().min(1).max(120).optional(),
    userId: z.string().uuid().optional(),
    patientId: z.string().uuid().optional(),
    data: workflowDataSchema.optional(),
  })
  .refine(
    (value) =>
      (!userIdOrPatientId(value) && !value.tenantId && !value.tenantSlug) ||
      Boolean(value.tenantId || value.tenantSlug),
    { message: "A tenant scope is required for user or patient recipients" },
  );

function userIdOrPatientId(value: { userId?: string; patientId?: string }) {
  return Boolean(value.userId || value.patientId);
}

export async function POST(request: NextRequest) {
  try {
    const expected = process.env.INTERNAL_API_KEY?.trim();
    if (!expected) {
      return NextResponse.json({ error: "Internal send endpoint is not configured" }, { status: 503 });
    }
    const internalKey = request.headers.get("x-internal-key")?.trim() || "";
    if (!timingSafeEqual(internalKey, expected)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let json: unknown;
    try {
      json = await request.json();
    } catch {
      return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
    }

    const parsed = internalSendSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 422 },
      );
    }

    const input = parsed.data;
    const eventScope = workflowEventScope(input.event);
    const hasTenantScope = Boolean(input.tenantId || input.tenantSlug);
    if (eventScope === "platform-invoice") {
      return NextResponse.json(
        { error: "Platform invoices must be sent through the verified billing flow" },
        { status: 409 },
      );
    }
    if (eventScope === "platform" && hasTenantScope) {
      return NextResponse.json(
        { error: "Platform events cannot be sent to tenant recipients" },
        { status: 409 },
      );
    }
    if (eventScope === "tenant" && !hasTenantScope) {
      return NextResponse.json(
        { error: "Tenant events require a verified tenant scope" },
        { status: 409 },
      );
    }

    let tenantSlug = input.tenantSlug;
    if (input.tenantId) {
      const [row] = await platformDb
        .select({ slug: tenants.slug })
        .from(tenants)
        .where(eq(tenants.id, input.tenantId))
        .limit(1)
        .catch(() => []);
      if (!row?.slug) {
        return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
      }
      if (tenantSlug && tenantSlug !== row.slug) {
        return NextResponse.json({ error: "Tenant scope mismatch" }, { status: 400 });
      }
      tenantSlug = row.slug;
    }

    if (tenantSlug) {
      const access = await getTenantAccess(request, tenantSlug).catch(() => null);
      if (!access?.ok || !access.tenant) {
        return NextResponse.json({ error: "Tenant access denied" }, { status: 403 });
      }
    }

    const data = input.data || {};
    const result = input.patientId
      ? await sendTenantPatientWorkflowEmail({
          tenantId: input.tenantId,
          slug: tenantSlug,
          patientId: input.patientId,
          event: input.event,
          data,
        })
      : input.userId
        ? await sendTenantUserWorkflowEmail({
            tenantId: input.tenantId,
            slug: tenantSlug,
            userId: input.userId,
            name: input.recipientName,
            event: input.event,
            data,
          })
        : tenantSlug
          ? await sendTenantWorkflowEmail({
              tenantId: input.tenantId,
              slug: tenantSlug,
              to: { email: input.to, name: input.recipientName },
              event: input.event,
              data,
            })
          : await sendPlatformWorkflowEmail({
              to: { email: input.to, name: input.recipientName },
              event: input.event,
              data,
            });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 409 });
    }
    return NextResponse.json(result);
  } catch (error) {
    console.error("Failed to send email:", error);
    return NextResponse.json({ error: "Failed to send email" }, { status: 500 });
  }
}
