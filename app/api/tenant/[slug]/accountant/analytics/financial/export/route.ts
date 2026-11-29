import { NextRequest } from "next/server";
import { getTenantAccess, tenantAccessResponse, type TenantAccess } from "@/lib/api/tenant-access";
import { fileResponse, toCsv } from "@/lib/accountant/server";
import { intervalForAccountantRange, normalizeAccountantRange } from "@/lib/accountant/analytics";
import { db } from "@/lib/db";

export type FinancialExportMetrics = {
  totalRevenue: number;
  accountsReceivable: number;
  totalExpenses: number;
  accountsPayable: number;
  netProfit: number;
  profitMargin: number;
};

export type FinancialExportTenant = Pick<NonNullable<TenantAccess["tenant"]>, "id" | "name" | "slug">;

/** The export must have a resolved, authorized tenant before producing any bytes. */
export function requireFinancialExportTenant(access: { ok: boolean; tenant?: FinancialExportTenant | null }) {
  const tenant = access.tenant;
  if (!access.ok || !tenant?.id || !tenant.slug || !tenant.name) return null;
  return tenant;
}

export function buildFinancialExportRows(
  tenant: FinancialExportTenant,
  format: string,
  metrics: FinancialExportMetrics,
  generatedAt = new Date(),
): Array<Array<string | number>> {
  return [
    ["Metric", "Value"],
    ["Tenant", tenant.name],
    ["Tenant ID", tenant.id],
    ["Tenant Slug", tenant.slug],
    ["Generated At", generatedAt.toISOString()],
    ["Format", format],
    ["Total Revenue", metrics.totalRevenue],
    ["Accounts Receivable", metrics.accountsReceivable],
    ["Total Expenses", metrics.totalExpenses],
    ["Accounts Payable", metrics.accountsPayable],
    ["Net Profit", metrics.netProfit],
    ["Profit Margin (%)", metrics.profitMargin],
  ];
}

/**
 * Tenant-owned financial data access. The authorized `tenantId` is used both as
 * a row filter and as the value a future tenant-aware `lib/db` must use for
 * branch routing; no connection URL is selected here.
 */
async function getTenantFinancialMetrics(tenantId: string, interval: string): Promise<FinancialExportMetrics> {
  // `lib/db` is the future branch-selection boundary. The active database proxy
  // is typed for Drizzle's builder API, so isolate the raw-query capability here.
  const rawDb = db as unknown as {
    $queryRaw: (query: TemplateStringsArray, ...values: unknown[]) => Promise<unknown[]>;
  };
  const [row] = await rawDb.$queryRaw`
    SELECT
      COALESCE((
        SELECT SUM(amount::numeric) FROM payments
        WHERE tenant_id = ${tenantId}
          AND status = 'completed'
          AND created_at >= CURRENT_DATE - ${interval}::interval
      ), 0) AS total_revenue,
      COALESCE((
        SELECT SUM(amount_due::numeric) FROM invoices
        WHERE tenant_id = ${tenantId}
          AND status NOT IN ('paid', 'cancelled')
          AND created_at >= CURRENT_DATE - ${interval}::interval
      ), 0) AS accounts_receivable,
      COALESCE((
        SELECT SUM(amount::numeric) FROM expenses
        WHERE tenant_id = ${tenantId}
          AND deleted_at IS NULL
          AND expense_date >= CURRENT_DATE - ${interval}::interval
      ), 0) AS total_expenses,
      COALESCE((
        SELECT SUM(amount::numeric - amount_paid::numeric) FROM accounts_payable
        WHERE tenant_id = ${tenantId}
          AND deleted_at IS NULL
          AND status <> 'paid'
          AND due_date >= CURRENT_DATE - ${interval}::interval
      ), 0) AS accounts_payable
  ` as Array<Record<string, unknown>>;

  const totalRevenue = Number(row?.total_revenue || 0);
  const accountsReceivable = Number(row?.accounts_receivable || 0);
  const totalExpenses = Number(row?.total_expenses || 0);
  const accountsPayable = Number(row?.accounts_payable || 0);
  const netProfit = totalRevenue - totalExpenses;

  return {
    totalRevenue,
    accountsReceivable,
    totalExpenses,
    accountsPayable,
    netProfit,
    profitMargin: totalRevenue ? (netProfit / totalRevenue) * 100 : 0,
  };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const access = await getTenantAccess(request, slug);
  const tenant = requireFinancialExportTenant(access);
  if (!tenant) {
    return tenantAccessResponse(access);
  }

  const searchParams = new URL(request.url).searchParams;
  const range = normalizeAccountantRange(searchParams.get("range"));
  const format = searchParams.get("format") || "pdf";
  const metrics = await getTenantFinancialMetrics(tenant.id, intervalForAccountantRange(range));
  const rows = buildFinancialExportRows(tenant, format, metrics);
  const safeSlug = tenant.slug.replace(/[^a-z0-9-]/gi, "_");

  return fileResponse(toCsv(rows), `financial-analysis-${safeSlug}.csv`, "text/csv");
}
