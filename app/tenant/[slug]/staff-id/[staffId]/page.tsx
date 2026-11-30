import { notFound } from "next/navigation";
import { eq, and, isNull } from "drizzle-orm";
import { Building2 } from "lucide-react";
import { db } from "@/lib/db";
import { tenantSettings, tenants } from "@/lib/db/schema";
import { getStaffRows } from "@/lib/tenant-staff";
import { DashboardDefinitionList, DashboardStatusBadge } from "@/components/zyraos-dashboard";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

function initials(name: string) {
  return name.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "ST";
}

function formatDate(value?: string | null) {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not recorded" : date.toLocaleDateString();
}

export default async function StaffIdPublicView({ params, searchParams }: { params: Promise<{ slug: string; staffId: string }>; searchParams: Promise<{ card?: string }> }) {
  const { slug, staffId } = await params;
  const { card } = await searchParams;
  const tenant = await db.query.tenants.findFirst({
    where: and(eq(tenants.slug, slug), isNull(tenants.deletedAt)),
    columns: { id: true, name: true, slug: true, logoUrl: true, isActive: true },
  });
  if (!tenant || !tenant.isActive) notFound();

  const [settingsRow, staff] = await Promise.all([
    db.query.tenantSettings.findFirst({ where: and(eq(tenantSettings.tenantId, tenant.id), eq(tenantSettings.key, "branding")) }).catch(() => null),
    getStaffRows(tenant.id),
  ]);
  const member = staff.find((item) => item.id === staffId);
  if (!member) notFound();

  const branding = settingsRow?.value && typeof settingsRow.value === "object" ? settingsRow.value as Record<string, any> : {};
  const accent = branding.primaryColor || "#F97316";
  const logoUrl = tenant.logoUrl || branding.logoUrl || "";
  const cardNumber = card || `CARD-${member.id.slice(0, 8).toUpperCase()}`;

  return (
    <main className="min-h-screen bg-muted/40 p-4 text-foreground sm:p-6 lg:p-10">
      <div className="mx-auto max-w-3xl space-y-4 sm:space-y-6">
        <PageHeader
          eyebrow="Verified Staff ID"
          title="Staff ID Verification"
          description="Verified staff ID front view. Confirm the person holding the card matches the profile photo and active status."
        />

        <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="h-1 w-full" style={{ background: accent }} />
          <div className="p-4 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
              <div className="flex min-w-0 items-center gap-3">
                {logoUrl ? <img src={logoUrl} alt="" className="size-14 shrink-0 rounded-2xl border border-border bg-muted object-contain p-2" /> : <div className="flex size-14 shrink-0 items-center justify-center rounded-2xl border border-border bg-muted text-muted-foreground"><Building2 className="size-7" /></div>}
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-muted-foreground">Official Staff ID</p>
                  <h2 className="mt-1 truncate text-xl font-black text-foreground sm:text-2xl">{tenant.name}</h2>
                </div>
              </div>
              <DashboardStatusBadge status={member.isActive ? "active" : "inactive"} />
            </div>

            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-[148px_minmax(0,1fr)] sm:gap-6">
              {member.avatar ? (
                <img src={member.avatar} alt={`${member.fullName} avatar`} className="size-36 max-w-full rounded-2xl border border-border object-cover" />
              ) : (
                <div className="flex size-36 max-w-full items-center justify-center rounded-2xl border border-border bg-muted text-4xl font-black text-muted-foreground">{initials(member.fullName)}</div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">Employee</p>
                <h3 className="mt-1 break-words text-3xl font-black leading-tight text-foreground sm:text-4xl">{member.fullName}</h3>
                <p className="mt-2 text-lg font-bold text-foreground/90">{member.title || member.roleLabel}</p>
                <p className="text-sm text-muted-foreground">{member.department || "General Department"}</p>
                <div className="mt-5 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                  <div className="min-w-0 rounded-xl border border-border bg-muted/30 p-3"><p className="text-muted-foreground">Employee No.</p><p className="mt-1 break-all font-mono font-bold tabular-nums text-foreground">{member.employeeId || member.id.slice(0, 8).toUpperCase()}</p></div>
                  <div className="min-w-0 rounded-xl border border-border bg-muted/30 p-3"><p className="text-muted-foreground">Card No.</p><p className="mt-1 break-all font-mono font-bold tabular-nums text-foreground">{cardNumber}</p></div>
                  <div className="min-w-0 rounded-xl border border-border bg-muted/30 p-3"><p className="text-muted-foreground">License</p><p className="mt-1 break-all font-mono font-bold text-foreground">{member.licenseNumber || "N/A"}</p></div>
                  <div className="min-w-0 rounded-xl border border-border bg-muted/30 p-3"><p className="text-muted-foreground">Started</p><p className="mt-1 font-mono font-bold text-foreground">{formatDate(member.startDate || member.createdAt)}</p></div>
                </div>
              </div>
            </div>

            <DashboardDefinitionList
              className="mt-6 border-t border-border pt-4"
              items={[
                { label: "Email", value: member.email },
                { label: "Phone", value: member.phone || "Not recorded" },
                { label: "Role", value: member.roleLabel },
                { label: "Emergency", value: member.emergencyContact || "Not recorded" },
                { label: "Department", value: member.department || "General" },
                { label: "Address", value: member.address || "Not recorded" },
              ]}
            />
          </div>
        </section>
      </div>
    </main>
  );
}
