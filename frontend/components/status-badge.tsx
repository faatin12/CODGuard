"use client";

import { useT } from "@/lib/i18n";
import type { OrderStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

const TONE: Record<OrderStatus, string> = {
  new: "bg-muted text-muted-foreground",
  assessed: "bg-info/12 text-sky-700 dark:text-sky-300",
  calling: "bg-violet-500/12 text-violet-700 dark:text-violet-300",
  awaiting_advance: "bg-warning/18 text-amber-800 dark:text-amber-200",
  shipped: "bg-blue-500/12 text-blue-700 dark:text-blue-300",
  delivered: "bg-success/12 text-emerald-700 dark:text-emerald-300",
  returned: "bg-destructive/12 text-red-700 dark:text-red-300",
  cancelled: "bg-muted text-muted-foreground line-through decoration-1",
};

export function StatusBadge({ status, label, className }: { status: OrderStatus; label?: string; className?: string }) {
  const { t } = useT();
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap",
        TONE[status],
        className,
      )}
    >
      <span aria-hidden className={cn("size-1.5 rounded-full bg-current", status === "calling" && "animate-pulse motion-reduce:animate-none")} />
      {label ?? t(`status.${status}`)}
    </span>
  );
}
