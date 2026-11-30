import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Zyraos-inspired dashboard furniture.
 *
 * The runtime keeps Joan's tenant-aware theming and authorization, but the
 * visual language follows the Zyraos stationery system: a restrained accent
 * rule, compact uppercase metadata, white card surfaces, hairline borders and
 * tabular figures. No school/auth vocabulary is ported into these primitives.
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
        <div key={item.label} className="flex items-start justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
          <dt className="text-sm text-muted-foreground">{item.label}</dt>
          <dd
            className={cn(
              "text-right text-sm font-medium text-foreground",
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
