"use client";

import { ShieldAlertIcon, ShieldCheckIcon, TriangleAlertIcon } from "lucide-react";
import { percent } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { RiskLevel } from "@/lib/types";
import { cn } from "@/lib/utils";

const TONE: Record<RiskLevel, string> = {
  low: "bg-success/12 text-emerald-700 ring-success/25 dark:text-emerald-300",
  medium: "bg-warning/18 text-amber-800 ring-warning/35 dark:text-amber-200",
  high: "bg-destructive/12 text-red-700 ring-destructive/25 dark:text-red-300",
};
const ICON = { low: ShieldCheckIcon, medium: TriangleAlertIcon, high: ShieldAlertIcon };

/** Level in words plus the percentage: colour is never the only signal. */
export function RiskBadge({ level, p, className }: { level: RiskLevel; p: number; className?: string }) {
  const { t } = useT();
  const Icon = ICON[level];
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset",
        TONE[level],
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      {t(`risk.${level}`)} · <span className="num">{percent(p)}</span>
    </span>
  );
}
