import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

interface SectionCardProps {
  title?: string;
  description?: string;
  /** Right-aligned area in the header (e.g. "View All" link, filter dropdown) */
  actions?: ReactNode;
  /** Optional emoji/icon string rendered before title (e.g. "📋", "💰") */
  leadIcon?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  /** Removes default padding for tables / lists that handle their own spacing */
  flush?: boolean;
}

/**
 * Multi-purpose content panel used for tables, lists, charts, etc.
 * Uses the Zyraos stationery card: hairline border, soft shadow and a
 * compact uppercase section header.
 */
export function SectionCard({
  title,
  description,
  actions,
  leadIcon,
  children,
  className,
  contentClassName,
  flush = false,
}: SectionCardProps) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border border-border bg-card shadow-sm",
        className
      )}
    >
      {(title || actions) && (
        <div className="flex flex-col gap-3 border-b border-border bg-gradient-to-r from-primary/[0.03] to-transparent px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-foreground">
              {leadIcon && <span className="text-muted-foreground">{leadIcon}</span>}
              {title}
            </h3>
            {description && (
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            )}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
        </div>
      )}
      <div className={cn(!flush && "p-4 sm:p-5", contentClassName)}>{children}</div>
    </div>
  );
}
