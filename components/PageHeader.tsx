import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  description?: string;
  eyebrow?: string;
  /** Right-side actions (buttons, filters, etc.) */
  actions?: ReactNode;
  className?: string;
}

/**
 * Shared dashboard masthead using the Zyraos stationery treatment: a thin
 * accent rule, uppercase context label, restrained typography and a card
 * surface with a hairline border.
 */
export function PageHeader({ title, subtitle, description, eyebrow, actions, className }: PageHeaderProps) {
  const supportingText = subtitle ?? description;

  return (
    <div
      className={cn(
        "relative mb-5 overflow-hidden rounded-2xl border border-border bg-card px-4 py-4 shadow-sm sm:mb-6 sm:px-6",
        className
      )}
    >
      <span className="absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r from-primary via-primary/50 to-transparent" />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          {eyebrow && (
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary-soft-foreground">
              {eyebrow}
            </p>
          )}
          <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{title}</h1>
          {supportingText && (
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{supportingText}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
      </div>
    </div>
  );
}
