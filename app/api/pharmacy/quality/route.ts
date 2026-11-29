import { NextRequest, NextResponse } from "next/server";
import { resolvePermissions, canAny } from "@/lib/auth/permission-engine";
import { auth } from "@/lib/auth/config";
import { resolveActiveAppUserFromSession } from "@/lib/api/tenant-access";
import { db } from "@/lib/db";
import { tenantSettings } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";

const QUALITY_KEY = "pharmacy_quality_records";

function normalizeRecords(value: unknown): any[] {
  return Array.isArray(value) ? value : [];
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const appUser = await resolveActiveAppUserFromSession(session);
    if (!appUser) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const permissions = await resolvePermissions(appUser.id);
    if (!canAny(permissions, ["pharmacy.quality.read", "pharmacy.read"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const tenantId = appUser.tenantId?.toString() || null;
    if (!tenantId) return NextResponse.json({ error: "No tenant context" }, { status: 400 });

    const { searchParams } = new URL(request.url);
    const filters = {
      result: searchParams.get('result') || undefined,
      testType: searchParams.get('testType') || undefined,
      inventoryItemId: searchParams.get('inventoryItemId') || undefined,
    };

    const row = await db.query.tenantSettings.findFirst({
      where: and(eq(tenantSettings.tenantId, tenantId), eq(tenantSettings.key, QUALITY_KEY)),
    });
    const records = normalizeRecords(row?.value).filter((record) => {
      if (filters.result && record.result !== filters.result) return false;
      if (filters.testType && record.testType !== filters.testType) return false;
      if (filters.inventoryItemId && record.inventoryItemId !== filters.inventoryItemId) return false;
      return true;
    });
    return NextResponse.json(records);
  } catch (error) {
    console.error('Error fetching quality control records:', error);
    return NextResponse.json({ error: "Failed to fetch quality control records" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const appUser = await resolveActiveAppUserFromSession(session);
    if (!appUser) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const permissions = await resolvePermissions(appUser.id);
    if (!canAny(permissions, ["pharmacy.quality.write", "pharmacy.update"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const tenantId = appUser.tenantId?.toString() || null;
    if (!tenantId) return NextResponse.json({ error: "No tenant context" }, { status: 400 });

    const data = await request.json();

    const existing = await db.query.tenantSettings.findFirst({
      where: and(eq(tenantSettings.tenantId, tenantId), eq(tenantSettings.key, QUALITY_KEY)),
    });
    const record = {
      ...data,
      id: data.id || crypto.randomUUID(),
      tenantId,
      testedBy: appUser.id,
      createdAt: new Date().toISOString(),
    };
    const nextRecords = [record, ...normalizeRecords(existing?.value)];
    if (existing) {
      await db.update(tenantSettings).set({ value: nextRecords, updatedAt: new Date(), updatedBy: appUser.id }).where(eq(tenantSettings.id, existing.id));
    } else {
      await db.insert(tenantSettings).values({ tenantId, key: QUALITY_KEY, value: nextRecords, updatedBy: appUser.id });
    }

    return NextResponse.json(record);
  } catch (error) {
    console.error('Error creating quality control record:', error);
    return NextResponse.json({ error: "Failed to create quality control record" }, { status: 500 });
  }
}
