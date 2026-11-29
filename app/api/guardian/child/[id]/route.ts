import { NextRequest, NextResponse } from "next/server";
import { GuardianService } from "@/lib/services/guardian.service";
import { resolvePermissions, canAny } from "@/lib/auth/permission-engine";
import { auth } from "@/lib/auth/config";
import { resolveActiveAppUserFromSession } from "@/lib/api/tenant-access";
import { db } from "@/lib/db";
import { guardianPatients, guardians } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";

const service = new GuardianService();

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const appUser = await resolveActiveAppUserFromSession(session);
    if (!appUser) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const { id } = await params;

    const relationship = await db
      .select({ id: guardianPatients.id })
      .from(guardianPatients)
      .innerJoin(guardians, eq(guardianPatients.guardianId, guardians.id))
      .where(and(eq(guardians.userId, appUser.id), eq(guardianPatients.patientId, id)))
      .limit(1);
    const isOwner = relationship.length > 0;

    const permissions = await resolvePermissions(appUser.id);
    if (!isOwner || !canAny(permissions, ["patient.read.own_child", "patient.read", "patients.read"], { isOwner })) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const data = await service.getChildDashboard(id);
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
