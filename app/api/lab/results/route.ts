import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { and, desc, eq, ilike, isNull, sql } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { findUniqueActiveUserByEmail } from "@/lib/api/tenant-access";
import { db } from "@/lib/db";
import { labOrders, labResults, notifications, patients, tenantSettings, users } from "@/lib/db/schema";
import { parseLabResultData, serializeLabResultData } from "@/lib/doctor/lab-results";
import { buildStorageAccountingBytes, recordTenantStorageUsage } from "@/lib/tenant-storage-usage";
import { getPlanLimitWarningResponse } from "@/lib/tenant-plan-usage";
import { sendTenantPatientWorkflowEmail } from "@/lib/email/notify";

async function resolveTenantId(user: { email: string }) {
  const candidates = await db.query.users.findMany({
    where: ilike(users.email, user.email),
    columns: { email: true, tenantId: true, isActive: true, deletedAt: true },
  });
  const profile = findUniqueActiveUserByEmail(candidates, user.email);
  return profile?.tenantId?.toString() || null;
}

async function saveUploadedFile(file: File | null) {
  if (!file || !file.size) return null;
  const extension = path.extname(file.name || "").slice(0, 10);
  const safeName = `${randomUUID()}${extension || ".bin"}`;
  const uploadsDir = path.join(process.cwd(), "public", "uploads", "lab-results");
  await mkdir(uploadsDir, { recursive: true });
  const filePath = path.join(uploadsDir, safeName);
  const buffer = Buffer.from(await file.arrayBuffer());
  await writeFile(filePath, buffer);
  return { url: `/uploads/lab-results/${safeName}`, bytes: buffer.length, name: file.name || safeName, mimeType: file.type || "application/octet-stream" };
}

async function markDeviceResultImported(tenantId: string, deviceResultId: string, labOrderId: string) {
  const existing = await db.query.tenantSettings.findFirst({
    where: and(eq(tenantSettings.tenantId, tenantId), eq(tenantSettings.key, "lab_device_results_queue")),
  });

  if (!existing || !Array.isArray(existing.value)) return;
  const nextQueue = existing.value.map((entry: any) =>
    String(entry.id) === deviceResultId
      ? {
          ...entry,
          status: "imported",
          importedAt: new Date().toISOString(),
          labOrderId,
        }
      : entry
  );

  await db
    .update(tenantSettings)
    .set({ value: nextQueue, updatedAt: new Date() })
    .where(eq(tenantSettings.id, existing.id));
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const tenantId = await resolveTenantId(session.user);
    if (!tenantId) return NextResponse.json({ error: "No tenant context" }, { status: 400 });

    const limit = Number(request.nextUrl.searchParams.get("limit") || "100");

    const rows = await db
      .select({
        id: labResults.id,
        labOrderId: labOrders.id,
        patientName: sql<string>`trim(concat(coalesce(${patients.firstName}, ''), ' ', coalesce(${patients.lastName}, '')))`,
        testType: labOrders.testName,
        resultData: labResults.resultData,
        fileUrl: labResults.fileUrl,
        createdAt: labResults.createdAt,
      })
      .from(labResults)
      .innerJoin(labOrders, eq(labOrders.id, labResults.labOrderId))
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .where(and(eq(labResults.tenantId, tenantId), isNull(labResults.deletedAt), isNull(labOrders.deletedAt)))
      .orderBy(desc(labResults.createdAt))
      .limit(limit);

    return NextResponse.json({
      results: rows.map((row) => {
        const parsed = parseLabResultData(row.resultData, row.fileUrl);
        return {
          id: row.id,
          labOrderId: row.labOrderId,
          patientName: row.patientName,
          testType: row.testType,
          resultData: row.resultData,
          fileUrl: parsed.fileUrl,
          status: parsed.status,
          createdAt: row.createdAt,
          notes: parsed.notes,
        };
      }),
    });
  } catch (error) {
    console.error("Failed to fetch lab results:", error);
    return NextResponse.json({ error: "Failed to fetch lab results" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const tenantId = await resolveTenantId(session.user);
    if (!tenantId) return NextResponse.json({ error: "No tenant context" }, { status: 400 });

    const contentType = request.headers.get("content-type") || "";
    let labOrderId: string | null = null;
    let resultData: any = null;
    let fileUrl: string | null = null;
    let uploadedBytes = 0;
    let uploadedMeta: Record<string, unknown> | null = null;
    let deviceResultId: string | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      labOrderId = String(formData.get("labOrderId") || "").trim() || null;
      deviceResultId = String(formData.get("deviceResultId") || "").trim() || null;
      const rawResultData = formData.get("resultData");
      resultData = rawResultData ? JSON.parse(String(rawResultData)) : null;
      const saved = await saveUploadedFile(formData.get("file") as File | null);
      fileUrl = saved?.url || null;
      uploadedBytes = saved?.bytes || 0;
      uploadedMeta = saved ? { name: saved.name, mimeType: saved.mimeType } : null;
    } else {
      const body = await request.json();
      labOrderId = String(body.labOrderId || "").trim() || null;
      resultData = body.resultData;
      fileUrl = body.fileUrl || null;
      deviceResultId = body.deviceResultId ? String(body.deviceResultId) : null;
    }

    if (!labOrderId || !resultData) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const order = await db
      .select({
        id: labOrders.id,
        tenantId: labOrders.tenantId,
        patientId: labOrders.patientId,
        doctorId: labOrders.doctorId,
        testName: labOrders.testName,
        patientName: patients.fullName,
      })
      .from(labOrders)
      .innerJoin(patients, eq(patients.id, labOrders.patientId))
      .where(and(eq(labOrders.id, String(labOrderId)), eq(labOrders.tenantId, tenantId), isNull(labOrders.deletedAt)))
      .limit(1);

    if (!order.length) {
      return NextResponse.json({ error: "Lab order not found" }, { status: 404 });
    }

    const parsed = parseLabResultData(resultData, fileUrl || null);
    const normalized = {
      ...parsed,
      status: "pending_review",
      publishedAt: new Date().toISOString(),
    };

    const [result] = await db
      .insert(labResults)
      .values({
        labOrderId: order[0].id,
        tenantId,
        resultData: serializeLabResultData(normalized),
        fileUrl: fileUrl || null,
      })
      .returning();

    await db
      .update(labOrders)
      .set({ status: "completed", completedAt: new Date(), updatedAt: new Date() })
      .where(eq(labOrders.id, order[0].id));

    if (order[0].doctorId) {
      await db.insert(notifications).values({
        tenantId,
        userId: order[0].doctorId,
        type: "lab_result_ready",
        title: "Lab result ready",
        message: `${order[0].testName || "Lab results"} are available for ${order[0].patientName || "a patient"}.`,
        metadata: {
          labOrderId: order[0].id,
          labResultId: result?.id || null,
          patientId: order[0].patientId,
        },
        read: false,
      });
    }

    if (deviceResultId) {
      await markDeviceResultImported(tenantId, deviceResultId, order[0].id);
    }

    if (order[0].patientId) {
      await sendTenantPatientWorkflowEmail({
        tenantId,
        patientId: order[0].patientId,
        event: "tenant.lab.result.ready",
        data: {
          filedAt: new Date().toISOString(),
          reference: result?.id || order[0].id,
        },
      }).catch(() => null);
    }

    // Count only after the upload and all tenant-owned writes have succeeded.
    const accountingBytes = buildStorageAccountingBytes(uploadedBytes, normalized);
    if (accountingBytes > 0) {
      await recordTenantStorageUsage({
        tenantId,
        source: "lab_result",
        sourceId: result?.id || order[0].id,
        bytes: accountingBytes,
        metadata: { file: uploadedMeta, jsonEstimated: uploadedBytes === 0 },
      }).catch(() => null);
    }

    // The upload and result are persisted before the advisory check, so a
    // storage limit can only add warning metadata and never reject the create.
    const planWarning = await getPlanLimitWarningResponse(tenantId, "storage");
    return NextResponse.json({ ...result, ...planWarning }, { status: 201 });
  } catch (error) {
    console.error("Failed to upload lab result:", error);
    return NextResponse.json({ error: "Failed to upload lab result" }, { status: 500 });
  }
}
