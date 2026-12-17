"use client";

import { taka } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { Action } from "@/lib/types";
import { cn } from "@/lib/utils";

const ACTIONS: Action[] = ["ship", "call", "advance"];

/**
 * Three labelled bars on one ৳ axis that includes zero, so a loss points left.
 * Plain HTML: every value is printed beside its bar, so no tooltip or legend is needed.
 */
export function EvChart({ ev, recommended }: { ev: Record<Action, number>; recommended: Action }) {
  const { t } = useT();
  const values = ACTIONS.map((action) => ev[action]);
  const min = Math.min(0, ...values);
  const span = Math.max(0, ...values) - min || 1;
  const zero = (-min / span) * 100;

  return (
    <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2">
      {ACTIONS.map((action) => {
        const width = (Math.abs(ev[action]) / span) * 100;
        const negative = ev[action] < 0;
        const best = action === recommended;
        return (
          <div key={action} className="col-span-3 grid grid-cols-subgrid items-center">
            <dt className={best ? "font-semibold" : "text-muted-foreground"}>{t(`option.${action}`)}</dt>
            <dd aria-hidden className="relative h-6">
              <span
                className={cn(
                  "absolute inset-y-1",
                  negative ? "rounded-l-sm" : "rounded-r-sm",
                  best ? "bg-primary" : "bg-foreground/25",
                )}
                style={{ left: `${negative ? zero - width : zero}%`, width: `${width}%` }}
              />
              <span className="absolute inset-y-0 w-px bg-foreground/50" style={{ left: `${zero}%` }} />
            </dd>
            <dd className={cn("text-right tabular-nums", best && "font-semibold")}>{taka(ev[action])}</dd>
          </div>
        );
      })}
    </dl>
  );
}
