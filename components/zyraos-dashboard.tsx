import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Badge } from "./ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "./ui/card";
import { Progress } from "./ui/progress";
import { Skeleton } from "./ui/skeleton";

/**
 * Zyraos-inspired dashboard furniture.
 *
 * The runtime keeps Joan's tenant-aware theming and authorization, but the
 * visual language follows the Zyraos stationery system: a restrained accent
 * rule, compact uppercase metadata, white card surfaces, hairline borders and
 * tabular figures. No institutional or credential vocabulary is ported into
 * these primitives.
 */

export function DashboardMasthead({
  eyebrow,
  title,
  description,
  actions,
  meta,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  meta?: Array<{ label: string; value: ReactNode }>;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm",
        className
      )}
    >
      <div className="h-1 w-full bg-gradient-to-r from-primary via-primary/60 to-transparent" />
      <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-5 sm:px-6">
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary-soft-foreground">
              {eyebrow}
            </p>
          )}
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
            {title}
          </h1>
          {description && (
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{description}</p>
          )}
          {meta && meta.length > 0 && (
            <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
              {meta.map((item) => (
                <div key={item.label} className="flex items-baseline gap-2">
                  <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">
                    {item.label}
                  </dt>
                  <dd className="font-mono text-xs font-medium tabular-nums text-foreground">
                    {item.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </section>
  );
}

export function DashboardKpiCard({
  title,
  value,
  description,
  icon: Icon,
  trend,
  isLoading,
  className,
}: {
  title: string;
  value: string | number;
  description?: string;
  icon?: LucideIcon;
  trend?: { value: number; isPositive: boolean; label: string };
  isLoading?: boolean;
  className?: string;
}) {
  if (isLoading) {
    return (
      <Card className={className}>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <Skeleton className="h-5 w-24" />
            {Icon ? <Skeleton className="h-6 w-6 rounded" /> : null}
          </div>
        </CardHeader>
        <CardContent>
          <Skeleton className="mb-2 h-8 w-32" />
          <Skeleton className="h-4 w-40" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={className}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base font-medium">{title}</CardTitle>
          {Icon ? <Icon className="h-6 w-6 text-muted-foreground" /> : null}
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-2">
          <div className="text-2xl font-bold tabular-nums">{value}</div>
          {description ? <CardDescription>{description}</CardDescription> : null}
          {trend ? (
            <div
              className={cn(
                "text-sm font-medium",
                trend.isPositive
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-red-600 dark:text-red-400"
              )}
            >
              {trend.isPositive ? "↑" : "↓"} {Math.abs(trend.value)}% {trend.label}
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

export type DashboardDistributionItem = {
  label: string;
  count: number;
  detail?: string;
};

export function DashboardEmptyState({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground",
        className
      )}
    >
      {label}
    </div>
  );
}

export function DashboardDistributionList({
  items,
  className,
}: {
  items: DashboardDistributionItem[];
  className?: string;
}) {
  const total = items.reduce((sum, item) => sum + Number(item.count || 0), 0);
  if (!items.length) return <DashboardEmptyState label="No distribution data yet." />;

  return (
    <div className={cn("space-y-4", className)}>
      {items.map((item) => {
        const value = Number(item.count || 0);
        const percent = total ? Math.round((value / total) * 100) : 0;
        return (
          <div key={item.label} className="space-y-2">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="truncate font-medium capitalize">
                {item.label.replace(/_/g, " ")}
              </span>
              <span className="shrink-0 text-muted-foreground">
                {item.detail || `${value} (${percent}%)`}
              </span>
            </div>
            <Progress value={percent} className="h-2" />
          </div>
        );
      })}
    </div>
  );
}

export type DashboardTrendPoint = {
  month: string;
  [key: string]: string | number | undefined;
};

export function DashboardMiniBarChart({
  data,
  valueKey,
  label,
  formatValue,
}: {
  data: DashboardTrendPoint[];
  valueKey: string;
  label: string;
  formatValue?: (value: number) => string;
}) {
  const maxValue = Math.max(...data.map((item) => Number(item[valueKey] || 0)), 0);
  if (!data.length) return <DashboardEmptyState label={`No ${label.toLowerCase()} data yet.`} />;

  return (
    <div className="flex h-56 items-end gap-3 rounded-2xl border bg-muted/20 p-4">
      {data.map((item) => {
        const value = Number(item[valueKey] || 0);
        const height = maxValue ? Math.max(8, (value / maxValue) * 100) : 8;
        return (
          <div
            key={`${item.month}-${valueKey}`}
            className="flex min-w-0 flex-1 flex-col items-center gap-2"
          >
            <div className="flex h-36 w-full items-end">
              <div
                className="w-full rounded-t-xl bg-primary/85 shadow-sm transition-all"
                style={{ height: `${height}%` }}
                title={`${item.month}: ${formatValue ? formatValue(value) : value}`}
              />
            </div>
            <span className="w-full truncate text-center text-[11px] text-muted-foreground">
              {item.month.replace(" 20", " ")}
            </span>
          </div>
        );
      })}
    </div>
  );
}

const DASHBOARD_STATUS_STYLES: Record<string, string> = {
  active: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  operational: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  healthy: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  excellent: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  success: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  filled: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  dispensed: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  paid: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300",
  good: "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300",
  info: "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300",
  approved: "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300",
  review: "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300",
  filling: "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300",
  inactive: "bg-slate-100 text-slate-800 dark:bg-slate-500/15 dark:text-slate-300",
  paused: "bg-slate-100 text-slate-800 dark:bg-slate-500/15 dark:text-slate-300",
  "on hold": "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
  cancelled: "bg-slate-100 text-slate-800 dark:bg-slate-500/15 dark:text-slate-300",
  trial: "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300",
  "in-progress": "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300",
  collected: "bg-blue-100 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300",
  routine: "bg-slate-100 text-slate-800 dark:bg-slate-500/15 dark:text-slate-300",
  normal: "bg-slate-100 text-slate-800 dark:bg-slate-500/15 dark:text-slate-300",
  stat: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
  urgent: "bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300",
  pending: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  warning: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  attention: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  degraded: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  overdue: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
  error: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
  failed: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
  critical: "bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300",
};

export function DashboardStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  return (
    <Badge
      className={cn(
        "capitalize",
        DASHBOARD_STATUS_STYLES[status] || DASHBOARD_STATUS_STYLES.inactive,
        className
      )}
    >
      {status}
    </Badge>
  );
}

export function DashboardDefinitionList({
  items,
  className,
}: {
  items: Array<{ label: string; value: ReactNode; mono?: boolean }>;
  className?: string;
}) {
  return (
    <dl className={cn("divide-y divide-border", className)}>
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <dt className="text-sm text-muted-foreground">{item.label}</dt>
          <dd
            className={cn(
              "break-words text-sm font-medium text-foreground sm:text-right",
              item.mono && "font-mono text-xs tabular-nums"
            )}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function DashboardQuickAction({
  icon: Icon,
  label,
  href,
  description,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  href?: string;
  description?: string;
  onClick?: () => void;
}) {
  const content = (
    <>
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-soft text-primary-soft-foreground">
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-foreground">{label}</span>
        {description && (
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{description}</span>
        )}
      </span>
    </>
  );

  const className =
    "flex w-full items-center gap-3 rounded-xl border border-border bg-card p-3 text-left transition hover:border-primary/40 hover:bg-primary-soft/40 hover:shadow-sm";

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={className}>
        {content}
      </button>
    );
  }

  if (href) {
    return (
      <a href={href} className={className}>
        {content}
      </a>
    );
  }

  return <div className={className}>{content}</div>;
}
