import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/* ----------------------------------------------------------------- *
 * KPICard — supports both the new tone-based API and the legacy     *
 * { color, trend: { value: number, label, isPositive } } API used   *
 * by the existing dashboard pages so we don't break anything.       *
 * ----------------------------------------------------------------- */

type Tone = "primary" | "success" | "warning" | "info" | "destructive" | "danger" | "neutral";
type LegacyColor = "green" | "yellow" | "red" | "blue" | "orange" | "purple" | "gray";

interface NewTrend {
  value: string;
  direction: "up" | "down" | "neutral";
}
interface LegacyTrend {
  value: number;
  label: string;
  isPositive: boolean;
}

export interface KPICardProps {
  title: string;
  value: ReactNode;
  subtitle?: ReactNode;
  icon?: LucideIcon;
  /** New API: semantic tone */
  tone?: Tone;
  /** Legacy API used by existing pages */
  color?: LegacyColor;
  /** Trend: accepts new shape OR legacy shape */
  trend?: NewTrend | LegacyTrend;
  className?: string;
}

const TONE_STYLES: Record<Tone, string> = {
  primary: "bg-primary-soft text-primary-soft-foreground",
  success: "bg-success-soft text-success-soft-foreground",
  warning: "bg-warning-soft text-warning-soft-foreground",
  info: "bg-info-soft text-info-soft-foreground",
  destructive: "bg-destructive-soft text-destructive-soft-foreground",
  danger: "bg-destructive-soft text-destructive-soft-foreground",
  neutral: "bg-muted text-muted-foreground",
};

const LEGACY_COLOR_TO_TONE: Record<LegacyColor, Tone> = {
  green: "success",
  yellow: "warning",
  orange: "primary",
  red: "destructive",
  blue: "info",
  purple: "info",
  gray: "neutral",
};

function isLegacyTrend(t: NewTrend | LegacyTrend): t is LegacyTrend {
  return typeof (t as LegacyTrend).isPositive === "boolean";
}

export function KPICard({
  title,
  value,
  subtitle,
  icon: Icon,
  tone,
  color,
  trend,
  className,
}: KPICardProps) {
  const resolvedTone: Tone = tone ?? (color ? LEGACY_COLOR_TO_TONE[color] : "neutral");

  let trendNode: ReactNode = null;
  if (trend) {
    if (isLegacyTrend(trend)) {
      const dir = trend.isPositive ? "up" : "down";
      trendNode = (
        <span
          className={cn(
            "rounded-md px-1.5 py-0.5 text-xs font-medium",
            dir === "up" && "bg-success-soft text-success-soft-foreground",
            dir === "down" && "bg-destructive-soft text-destructive-soft-foreground"
          )}
        >
          {trend.isPositive ? "+" : ""}{trend.value}% {trend.label}
        </span>
      );
    } else {
      trendNode = (
        <span
          className={cn(
            "rounded-md px-1.5 py-0.5 text-xs font-medium",
            trend.direction === "up" && "bg-success-soft text-success-soft-foreground",
            trend.direction === "down" && "bg-destructive-soft text-destructive-soft-foreground",
            trend.direction === "neutral" && "bg-muted text-muted-foreground"
          )}
        >
          {trend.value}
        </span>
      );
    }
  }

  return (
    <div
      className={cn(
        "rounded-2xl border border-border bg-gradient-to-t from-primary/[0.03] to-card p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5",
        className
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{title}</p>
        {Icon && (
          <div
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
              TONE_STYLES[resolvedTone]
            )}
          >
            <Icon className="h-4 w-4" />
          </div>
        )}
      </div>

      <div className="mt-3 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
        {value}
      </div>

      {(subtitle || trendNode) && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {trendNode}
          {subtitle && <span>{subtitle}</span>}
        </div>
      )}
    </div>
  );
}
