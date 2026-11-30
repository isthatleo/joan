"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { DashboardGreeting } from "./DashboardGreeting";
import {
  DashboardDistributionList,
  DashboardEmptyState,
  DashboardKpiCard,
  DashboardMasthead,
  DashboardMiniBarChart,
  DashboardQuickAction,
  DashboardStatusBadge,
  type DashboardDistributionItem,
  type DashboardTrendPoint,
} from "./zyraos-dashboard";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "./ui";

export function RoleDashboardFrame({
  roleLabel,
  eyebrow,
  title,
  description,
  actions,
  meta,
  error,
  children,
}: {
  roleLabel: string;
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
  meta?: Array<{ label: string; value: ReactNode }>;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <DashboardGreeting roleLabel={roleLabel} />
      <DashboardMasthead
        eyebrow={eyebrow}
        title={title}
        description={description}
        meta={meta}
        actions={actions}
        className="rounded-3xl"
      />
      {error ? (
        <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </div>
      ) : null}
      {children}
    </div>
  );
}

export function RoleDashboardRefreshButton({
  onClick,
  isRefreshing,
}: {
  onClick: () => void;
  isRefreshing?: boolean;
}) {
  return (
    <Button variant="outline" onClick={onClick} disabled={isRefreshing}>
      <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} />
      {isRefreshing ? "Refreshing…" : "Refresh"}
    </Button>
  );
}

export type RoleDashboardKpiItem = {
  title: string;
  value: string | number;
  description?: string;
  icon?: LucideIcon;
  trend?: { value: number; isPositive: boolean; label: string };
};

export function RoleDashboardKpis({
  items,
  isLoading,
  className,
}: {
  items: RoleDashboardKpiItem[];
  isLoading?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-4 md:grid-cols-2 xl:grid-cols-4", className)}>
      {items.map((item) => (
        <DashboardKpiCard key={item.title} {...item} isLoading={isLoading} />
      ))}
    </div>
  );
}

export function RoleDashboardSection({
  title,
  description,
  action,
  children,
  isLoading,
  skeletonRows = 3,
  className,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  isLoading?: boolean;
  skeletonRows?: number;
  className?: string;
}) {
  return (
    <Card className={cn("bg-card/85 backdrop-blur", className)}>
      <CardHeader className={cn("pb-3", !description && "pb-2")}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <CardTitle className="text-base">{title}</CardTitle>
            {description ? <CardDescription>{description}</CardDescription> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: skeletonRows }).map((_, index) => (
              <Skeleton key={index} className="h-16 w-full rounded-2xl" />
            ))}
          </div>
        ) : (
          children
        )}
      </CardContent>
    </Card>
  );
}

export function RoleDashboardTabs({
  tabs,
  isLoading,
}: {
  tabs: Array<{
    value: string;
    label: string;
    title: string;
    description?: string;
    content: ReactNode;
  }>;
  isLoading?: boolean;
}) {
  if (!tabs.length) return null;

  return (
    <Tabs defaultValue={tabs[0].value} className="space-y-4">
      <TabsList className="flex h-auto max-w-full flex-wrap justify-start gap-1 rounded-2xl bg-muted/70 p-1 sm:rounded-full">
        {tabs.map((tab) => (
          <TabsTrigger
            key={tab.value}
            value={tab.value}
            className="rounded-full data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent key={tab.value} value={tab.value} className="mt-0">
          <Card>
            <CardHeader>
              <CardTitle>{tab.title}</CardTitle>
              {tab.description ? <CardDescription>{tab.description}</CardDescription> : null}
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <Skeleton className="h-56 w-full rounded-2xl" />
              ) : (
                tab.content
              )}
            </CardContent>
          </Card>
        </TabsContent>
      ))}
    </Tabs>
  );
}

export function RoleDashboardAlertPanel({
  alerts,
  isLoading,
  title = "Operational Alerts",
  description = "Live items that need attention.",
  emptyLabel = "No operational alerts. Current indicators are healthy.",
}: {
  alerts: Array<{
    severity: "critical" | "warning" | "info";
    title: string;
    description: string;
    href?: string;
  }>;
  isLoading?: boolean;
  title?: string;
  description?: string;
  emptyLabel?: string;
}) {
  return (
    <RoleDashboardSection title={title} description={description} isLoading={isLoading}>
      {alerts.length ? (
        <div className="space-y-3">
          {alerts.map((alert) => {
            const body = (
              <div className="flex items-start justify-between gap-3">
                <div>
                  <DashboardStatusBadge status={alert.severity} className="mb-2" />
                  <p className="font-medium">{alert.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{alert.description}</p>
                </div>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
              </div>
            );
            const className =
              "block rounded-2xl border bg-muted/20 p-4 transition-colors hover:bg-muted/50";
            return alert.href ? (
              <Link key={`${alert.severity}-${alert.title}`} href={alert.href} className={className}>
                {body}
              </Link>
            ) : (
              <div key={`${alert.severity}-${alert.title}`} className={className}>
                {body}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-700 dark:text-emerald-300">
          {emptyLabel}
        </div>
      )}
    </RoleDashboardSection>
  );
}

export function RoleDashboardMetricStrip({
  items,
  isLoading,
}: {
  items: Array<{ label: string; value: string | number; hint?: string }>;
  isLoading?: boolean;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((item) => (
        <div key={item.label} className="rounded-2xl border bg-muted/20 p-4">
          {isLoading ? (
            <>
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-3 h-8 w-16" />
            </>
          ) : (
            <>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {item.label}
              </p>
              <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">{item.value}</p>
              {item.hint ? <p className="mt-1 text-xs text-muted-foreground">{item.hint}</p> : null}
            </>
          )}
        </div>
      ))}
    </div>
  );
}

export function RoleDashboardQuickActions({
  actions,
}: {
  actions: Array<{
    label: string;
    href: string;
    description?: string;
    icon: LucideIcon;
  }>;
}) {
  if (!actions.length) return <DashboardEmptyState label="No quick actions available for this role." />;

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {actions.map((action) => (
        <DashboardQuickAction
          key={action.label}
          icon={action.icon}
          label={action.label}
          href={action.href}
          description={action.description}
        />
      ))}
    </div>
  );
}

export function RoleDashboardDistributionGrid({
  cards,
  isLoading,
}: {
  cards: Array<{
    title: string;
    description?: string;
    items: DashboardDistributionItem[];
  }>;
  isLoading?: boolean;
}) {
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      {cards.map((card) => (
        <RoleDashboardSection
          key={card.title}
          title={card.title}
          description={card.description}
          isLoading={isLoading}
        >
          <DashboardDistributionList items={card.items} />
        </RoleDashboardSection>
      ))}
    </div>
  );
}

export function RoleDashboardTimeline({
  items,
  isLoading,
  emptyLabel,
}: {
  items: Array<{
    id: string;
    title: string;
    subtitle?: string;
    value?: ReactNode;
    status?: string;
    href?: string;
  }>;
  isLoading?: boolean;
  emptyLabel: string;
}) {
  if (!isLoading && !items.length) return <DashboardEmptyState label={emptyLabel} />;

  return (
    <div className="space-y-3">
      {isLoading
        ? Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-16 w-full rounded-2xl" />
          ))
        : items.map((item) => {
            const body = (
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{item.title}</p>
                  {item.subtitle ? (
                    <p className="mt-1 truncate text-sm text-muted-foreground">{item.subtitle}</p>
                  ) : null}
                </div>
                <div className="shrink-0 text-right">
                  {item.value ? <p className="text-sm font-medium tabular-nums">{item.value}</p> : null}
                  {item.status ? <DashboardStatusBadge status={item.status} /> : null}
                </div>
              </div>
            );
            const className = "block rounded-2xl border bg-muted/20 p-4 transition-colors hover:bg-muted/40";
            return item.href ? (
              <Link key={item.id} href={item.href} className={className}>
                {body}
              </Link>
            ) : (
              <div key={item.id} className={className}>
                {body}
              </div>
            );
          })}
    </div>
  );
}

export function RoleDashboardChartCard({
  title,
  description,
  data,
  valueKey,
  label,
  formatValue,
  isLoading,
}: {
  title: string;
  description?: string;
  data: DashboardTrendPoint[];
  valueKey: string;
  label: string;
  formatValue?: (value: number) => string;
  isLoading?: boolean;
}) {
  return (
    <RoleDashboardSection title={title} description={description} isLoading={isLoading} skeletonRows={1}>
      <DashboardMiniBarChart
        data={data}
        valueKey={valueKey}
        label={label}
        formatValue={formatValue}
      />
    </RoleDashboardSection>
  );
}

export function RoleDashboardTable<T extends { id: string }>({
  title,
  description,
  columns,
  rows,
  emptyLabel,
  isLoading,
}: {
  title?: string;
  description?: string;
  columns: Array<{ key: string; label: string; align?: "left" | "right" }>;
  rows: T[];
  emptyLabel: string;
  isLoading?: boolean;
}) {
  const body = !isLoading && !rows.length ? (
    <DashboardEmptyState label={emptyLabel} />
  ) : (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((column) => (
              <TableHead
                key={column.key}
                className={cn(column.align === "right" && "text-right")}
              >
                {column.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading
            ? Array.from({ length: 4 }).map((_, rowIndex) => (
                <TableRow key={`skeleton-${rowIndex}`}>
                  {columns.map((column) => (
                    <TableCell key={column.key}>
                      <Skeleton className="h-4 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            : rows.map((row) => (
                <TableRow key={row.id}>
                  {columns.map((column) => (
                    <TableCell
                      key={column.key}
                      className={cn(column.align === "right" && "text-right")}
                    >
                      {(row as Record<string, unknown>)[column.key] as ReactNode}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
        </TableBody>
      </Table>
    </div>
  );

  if (!title) return body;

  return (
    <RoleDashboardSection title={title} description={description} isLoading={false}>
      {body}
    </RoleDashboardSection>
  );
}
