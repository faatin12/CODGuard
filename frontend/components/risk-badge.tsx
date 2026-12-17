"use client";

import { Badge } from "@/components/ui/badge";
import { percent } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { RiskLevel } from "@/lib/types";
import { cn } from "@/lib/utils";

const TONE: Record<RiskLevel, string> = {
  low: "bg-emerald-100 text-emerald-900",
  medium: "bg-amber-100 text-amber-950",
  high: "bg-red-100 text-red-900",
};

/** Level in words plus the percentage: colour is never the only signal. */
export function RiskBadge({ level, p }: { level: RiskLevel; p: number }) {
  const { t } = useT();
  return (
    <Badge className={cn("h-6 tabular-nums", TONE[level])}>
      {t(`risk.${level}`)} · {percent(p)}
    </Badge>
  );
}
