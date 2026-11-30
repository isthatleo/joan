import { CheckCircle2, Clock3, FileCheck2 } from "lucide-react";
import { PageHeader, SectionCard, StatCard, StatusPill } from "@/components/ui";

export default function InsuranceClaimsPage() {
  const claims = [
    { id: "CLM001", invoice: "INV-001", status: "Approved", amount: "$2,500", submittedDate: "2026-04-10" },
    { id: "CLM002", invoice: "INV-002", status: "Pending", amount: "$3,200", submittedDate: "2026-04-12" },
    { id: "CLM003", invoice: "INV-003", status: "Rejected", amount: "$1,800", submittedDate: "2026-04-08" },
  ];

  const toneForStatus = (status: string): "success" | "warning" | "destructive" => {
    if (status === "Approved") return "success";
    if (status === "Pending") return "warning";
    return "destructive";
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="FINANCE / INSURANCE CLAIMS"
        title="Insurance Claims"
        subtitle="Claim submissions and reimbursement status"
        className="mb-0"
      />

      <div className="grid gap-4 md:grid-cols-3">
        <StatCard title="Submitted" value="45" icon={FileCheck2} tone="info" />
        <StatCard title="Approved" value="38" icon={CheckCircle2} tone="success" />
        <StatCard title="Pending" value="5" icon={Clock3} tone="warning" />
      </div>

      <SectionCard title="Claims Register" description="Submitted claims and current decisions" flush>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y border-border bg-muted/40">
              <tr className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <th className="px-5 py-3 text-left">Claim ID</th>
                <th className="px-5 py-3 text-left">Invoice</th>
                <th className="px-5 py-3 text-right">Amount</th>
                <th className="px-5 py-3 text-left">Status</th>
                <th className="px-5 py-3 text-left">Submitted</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {claims.map((claim) => (
                <tr key={claim.id} className="transition-colors hover:bg-muted/30">
                  <td className="px-5 py-3 font-medium text-foreground">{claim.id}</td>
                  <td className="px-5 py-3 font-mono text-xs text-muted-foreground">{claim.invoice}</td>
                  <td className="px-5 py-3 text-right font-medium tabular-nums text-foreground">{claim.amount}</td>
                  <td className="px-5 py-3">
                    <StatusPill tone={toneForStatus(claim.status)} withDot>{claim.status}</StatusPill>
                  </td>
                  <td className="px-5 py-3 tabular-nums text-muted-foreground">{claim.submittedDate}</td>
                  <td className="px-5 py-3 text-right">
                    <button className="text-sm font-medium text-primary hover:underline">Details</button>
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
