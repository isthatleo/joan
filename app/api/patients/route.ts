import { NextRequest, NextResponse } from "next/server";
import { PatientService } from "@/lib/services/patient.service";
import { resolvePermissions, can } from "@/lib/auth/permission-engine";
import { auth } from "@/lib/auth/config";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { ilike } from "drizzle-orm";
import { findUniqueActiveUserByEmail } from "@/lib/api/tenant-access";
import { getPlanLimitWarningResponse } from "@/lib/tenant-plan-usage";

const service = new PatientService();

/**
 * Patient data is always scoped to the tenant resolved from the verified
 * session user. A super_admin role is not a bypass: a concrete server-derived
 * tenant is still required, and a client-supplied tenantId is never trusted.
 */
export function resolvePatientTenantId(appUser: { tenantId?: string | null; role?: string | null } | null | undefined) {
  return appUser?.tenantId?.toString() || null;
}

async function resolvePatientCaller(email: string) {
  const candidates = await db.query.users.findMany({
    where: ilike(users.email, email),
    columns: { id: true, email: true, tenantId: true, role: true, isActive: true, deletedAt: true },
  });
  return findUniqueActiveUserByEmail(candidates, email);
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const permissions = await resolvePermissions(session.user.id);
    if (!can(permissions, "patient.read")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const profile = await resolvePatientCaller(session.user.email);
    const tenantId = resolvePatientTenantId(profile);
    if (!tenantId) return NextResponse.json({ error: "No tenant context" }, { status: 400 });

    const patients = await service.getPatientsByTenant(tenantId);
    return NextResponse.json(patients);
  } catch (error) {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const permissions = await resolvePermissions(session.user.id);
    if (!can(permissions, "patient.write")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const profile = await resolvePatientCaller(session.user.email);
    const tenantId = resolvePatientTenantId(profile);
    if (!tenantId) {
      return NextResponse.json({ error: "No tenant context" }, { status: 400 });
    }

    const data = await request.json();
    // A new patient is always created under the caller's own tenant — never a
    // client-supplied tenantId, including for an explicit super-admin caller.
    data.tenantId = tenantId;
    const created = await service.createPatient(data);
    const planWarning = await getPlanLimitWarningResponse(tenantId, "clients");
    const createdRows = Array.isArray(created) ? created : [created];
    const patient = createdRows[0] ?? null;
    return NextResponse.json({
      ...(patient && typeof patient === "object" ? patient : {}),
      patient,
      patients: createdRows,
      ...planWarning,
    }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
