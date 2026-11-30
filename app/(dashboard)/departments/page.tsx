import { BedDouble, Building2, CheckCircle2, Users } from "lucide-react";
import { Button, PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

export default function DepartmentsPage() {
  const departments = [
    { id: 1, name: "Emergency", beds: 20, staffCount: 15, status: "Active" },
    { id: 2, name: "Cardiology", beds: 30, staffCount: 22, status: "Active" },
    { id: 3, name: "ICU", beds: 15, staffCount: 18, status: "Active" },
    { id: 4, name: "Pediatrics", beds: 25, staffCount: 16, status: "Active" },
  ];

  const totalBeds = departments.reduce((sum, dept) => sum + dept.beds, 0);
  const totalStaff = departments.reduce((sum, dept) => sum + dept.staffCount, 0);
  const activeDepartments = departments.filter((dept) => dept.status === "Active").length;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="OPERATIONS / DEPARTMENTS"
        title="Department Management"
        subtitle="Service lines, capacity and staffing across the workspace"
        className="mb-0"
        actions={<Button><Building2 className="size-4" /> Add Department</Button>}
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard title="Departments" value={departments.length} icon={Building2} tone="primary" />
        <StatCard title="Total Beds" value={totalBeds} icon={BedDouble} tone="info" />
        <StatCard title="Staff Members" value={totalStaff} icon={Users} tone="primary" />
        <StatCard title="Active Departments" value={activeDepartments} icon={CheckCircle2} tone="success" />
      </div>

      <SectionCard title="Department Register" description="Configured service lines" flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y border-border bg-muted/40">
              <tr className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <th className="px-5 py-3 text-left">Department</th>
                <th className="px-5 py-3 text-right">Beds</th>
                <th className="px-5 py-3 text-right">Staff</th>
                <th className="px-5 py-3 text-left">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {departments.map((dept) => (
                <tr key={dept.id} className="transition-colors hover:bg-muted/30">
                  <td className="px-5 py-3 font-medium text-foreground">{dept.name}</td>
                  <td className="px-5 py-3 text-right tabular-nums text-foreground">{dept.beds}</td>
                  <td className="px-5 py-3 text-right tabular-nums text-foreground">{dept.staffCount}</td>
                  <td className="px-5 py-3">
                    <StatusPill tone={dept.status === "Active" ? "success" : "neutral"} withDot>
                      {dept.status}
                    </StatusPill>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <div className="inline-flex items-center gap-3">
                      <button className="text-sm font-medium text-primary hover:underline">Edit</button>
                      <button className="text-sm font-medium text-destructive hover:underline">Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
