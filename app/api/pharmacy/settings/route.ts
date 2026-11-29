import { NextRequest, NextResponse } from "next/server";
import { resolvePermissions, canAny } from "@/lib/auth/permission-engine";
import { auth } from "@/lib/auth/config";
import { resolveActiveAppUserFromSession } from "@/lib/api/tenant-access";
import { db } from "@/lib/db";
import { tenantSettings } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";

const SETTINGS_KEY = "pharmacy_settings";

export async function GET(request: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const appUser = await resolveActiveAppUserFromSession(session);
    if (!appUser) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const permissions = await resolvePermissions(appUser.id);
    if (!canAny(permissions, ["pharmacy.settings.read", "pharmacy.read"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const tenantId = appUser.tenantId?.toString() || null;
    if (!tenantId) return NextResponse.json({ error: "No tenant context" }, { status: 400 });

    const row = await db.query.tenantSettings.findFirst({
      where: and(eq(tenantSettings.tenantId, tenantId), eq(tenantSettings.key, SETTINGS_KEY)),
    });
    return NextResponse.json(row?.value || {});
  } catch (error) {
    console.error('Error fetching pharmacy settings:', error);
    return NextResponse.json({ error: "Failed to fetch pharmacy settings" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const appUser = await resolveActiveAppUserFromSession(session);
    if (!appUser) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const permissions = await resolvePermissions(appUser.id);
    if (!canAny(permissions, ["pharmacy.settings.write", "pharmacy.update"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const tenantId = appUser.tenantId?.toString() || null;
    if (!tenantId) return NextResponse.json({ error: "No tenant context" }, { status: 400 });

    const settings = await request.json();

    const existing = await db.query.tenantSettings.findFirst({
      where: and(eq(tenantSettings.tenantId, tenantId), eq(tenantSettings.key, SETTINGS_KEY)),
    });
    if (existing) {
      const [updated] = await db.update(tenantSettings).set({ value: settings, updatedAt: new Date(), updatedBy: appUser.id }).where(eq(tenantSettings.id, existing.id)).returning();
      return NextResponse.json(updated.value);
    }
    const [created] = await db.insert(tenantSettings).values({ tenantId, key: SETTINGS_KEY, value: settings, updatedBy: appUser.id }).returning();
    return NextResponse.json(created.value);
  } catch (error) {
    console.error('Error updating pharmacy settings:', error);
    return NextResponse.json({ error: "Failed to update pharmacy settings" }, { status: 500 });
  }
}
