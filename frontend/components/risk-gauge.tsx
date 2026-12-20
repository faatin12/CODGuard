"use client";

import { percent } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { RiskLevel } from "@/lib/types";
import { cn } from "@/lib/utils";

const STROKE: Record<RiskLevel, string> = {
  low: "stroke-success",
  medium: "stroke-warning",
  high: "stroke-destructive",
};

/** Ring gauge: the percent is printed in the middle and the level in words below, so colour is not the only cue. */
export function RiskGauge({ level, p, size = 132 }: { level: RiskLevel; p: number; size?: number }) {
  const { t } = useT();
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div
      className="relative grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${t(`risk.${level}`)} ${percent(p)}`}
    >
      <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="stroke-muted" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, Math.max(0, p)))}
          className={cn("transition-[stroke-dashoffset] duration-700 motion-reduce:transition-none", STROKE[level])}
        />
      </svg>
      <div className="relative flex flex-col items-center leading-tight">
        <span className="num text-3xl font-semibold">{percent(p)}</span>
        <span className="text-xs font-medium text-muted-foreground">{t(`risk.${level}`)}</span>
      </div>
    </div>
  );
}
