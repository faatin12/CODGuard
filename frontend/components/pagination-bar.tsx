"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useT } from "@/lib/i18n";

export const PAGE_SIZES = [10, 25, 50, 100] as const;

/** 1 … 4 5 [6] 7 8 … 20: always first, last and two neighbours of the current page. */
function pageList(page: number, pages: number): (number | "gap")[] {
  const keep = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const out: (number | "gap")[] = [];
  let last = 0;
  for (const n of [...keep].sort((a, b) => a - b)) {
    if (n - last > 1) out.push("gap");
    out.push(n);
    last = n;
  }
  return out;
}

export function PaginationBar({
  page,
  pageSize,
  count,
  onPage,
  onPageSize,
}: {
  page: number;
  pageSize: number;
  count: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
}) {
  const { t } = useT();
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, count);
  // Nothing to page through, and no smaller size would split it: hide the bar.
  if (count <= PAGE_SIZES[0]) return null;

  return (
    <nav aria-label={t("pager.label")} className="flex flex-col items-center justify-between gap-3 sm:flex-row">
      <p className="num text-sm text-muted-foreground" aria-live="polite">
        {t("pager.showing", { from, to, count })}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          {t("pager.perPage")}
          <Select
            items={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
            value={String(pageSize)}
            onValueChange={(v) => onPageSize(Number(v))}
          >
            <SelectTrigger aria-label={t("pager.perPage")} className="num h-11 w-20">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((n) => (
                <SelectItem key={n} value={String(n)} className="num min-h-10">
                  {n}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center gap-1">
          <Button variant="outline" className="size-11" aria-label={t("orders.prev")} disabled={page <= 1} onClick={() => onPage(page - 1)}>
            <ChevronLeftIcon aria-hidden />
          </Button>
          {pageList(page, pages).map((n, i) =>
            n === "gap" ? (
              <span key={`gap${i}`} aria-hidden className="w-6 text-center text-muted-foreground">
                …
              </span>
            ) : (
              <Button
                key={n}
                variant={n === page ? "default" : "ghost"}
                className="num size-11"
                aria-label={t("pager.page", { n })}
                aria-current={n === page ? "page" : undefined}
                onClick={() => onPage(n)}
              >
                {n}
              </Button>
            ),
          )}
          <Button variant="outline" className="size-11" aria-label={t("orders.next")} disabled={page >= pages} onClick={() => onPage(page + 1)}>
            <ChevronRightIcon aria-hidden />
          </Button>
        </div>
      </div>
    </nav>
  );
}
