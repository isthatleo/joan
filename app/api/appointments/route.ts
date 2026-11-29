import { NextRequest, NextResponse } from "next/server";
import { AppointmentService } from "@/lib/services/appointment.service";
import { resolvePermissions, canAny } from "@/lib/auth/permission-engine";
import { auth } from "@/lib/auth/config";
import { resolveActiveAppUserFromSession } from "@/lib/api/tenant-access";

const service = new AppointmentService();

/**
 * Appointment creation must use the caller's server-derived tenant. A client
 * supplied tenantId is never authority, including for explicit super admins.
 */
export function resolveAppointmentTenantId(appUser: { tenantId?: string | null } | null | undefined) {
  return appUser?.tenantId?.toString() || null;
}

export async function GET(request: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const appUser = await resolveActiveAppUserFromSession(session);
    if (!appUser) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const permissions = await resolvePermissions(appUser.id);
    if (!canAny(permissions, ["appointment.read", "appointments.read"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const tenantId = resolveAppointmentTenantId(appUser);
    if (!tenantId) return NextResponse.json({ error: "No tenant context" }, { status: 400 });

    const appointments = await service.getAppointmentsByTenant(tenantId);
    return NextResponse.json(appointments);
  } catch (error) {
    return NextResponse.json({ error: "Failed to fetch appointments" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const appUser = await resolveActiveAppUserFromSession(session);
    if (!appUser) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const permissions = await resolvePermissions(appUser.id);
    if (!canAny(permissions, ["appointment.write", "appointments.update"])) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const tenantId = resolveAppointmentTenantId(appUser);
    if (!tenantId) return NextResponse.json({ error: "No tenant context" }, { status: 400 });

    const data = await request.json();
    data.tenantId = tenantId;
    const appointment = await service.createAppointment(data);
    return NextResponse.json(appointment);
  } catch (error) {
    return NextResponse.json({ error: "Failed to create appointment" }, { status: 500 });
  }
}
