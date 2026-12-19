"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import useSWR from "swr";
import { LoadError } from "@/components/load-error";
import { RiskBadge } from "@/components/risk-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { get } from "@/lib/api";
import { taka } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { Order, Page } from "@/lib/types";

type Filter = "all" | "review";
const STATUSES = ["assessed", "calling", "awaiting_advance", "shipped", "delivered", "returned", "cancelled"] as const;

export default function OrdersList() {
  return (
    <Suspense>
      <Orders />
    </Suspense>
  );
}

function Orders() {
  const { t } = useT();
  // Filters live in the query string so back/forward and shared links restore them.
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const filter: Filter = params.get("review") === "1" ? "review" : "all";
  const status = params.get("status") ?? "";
  const recommended = params.get("recommended") ?? "";
  const page = Number(params.get("page")) || 1;
  function setParams(changes: Record<string, string>) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries({ page: "", ...changes })) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    router.replace(`${path}?${next}`);
  }
  const { data, error, isLoading, mutate } = useSWR<Page<Order>>(
    `/api/orders?page=${page}${filter === "review" ? "&review=1" : ""}${status ? `&status=${status}` : ""}${recommended ? `&recommended=${recommended}` : ""}`,
    get,
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t("orders.title")}</h1>
        <Tabs
          value={filter}
          onValueChange={(value) => setParams({ review: value === "review" ? "1" : "" })}
        >
          <TabsList className="h-11!">
            <TabsTrigger value="all" className="px-3">
              {t("orders.all")}
            </TabsTrigger>
            <TabsTrigger value="review" className="px-3">
              {t("orders.review")}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <select
          aria-label={t("orders.status")}
          className="h-11 min-w-0 rounded-md border bg-background px-3"
          value={status}
          onChange={(e) => setParams({ status: e.target.value })}
        >
          <option value="">{t("orders.anyStatus")}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`status.${s}`)}
            </option>
          ))}
        </select>
        <select
          aria-label={t("orders.action")}
          className="h-11 min-w-0 rounded-md border bg-background px-3"
          value={recommended}
          onChange={(e) => setParams({ recommended: e.target.value })}
        >
          <option value="">{t("orders.anyAction")}</option>
          {(["ship", "call", "advance"] as const).map((a) => (
            <option key={a} value={a}>
              {t(`action.${a}`)}
            </option>
          ))}
        </select>
      </div>

      {error && !data && <LoadError error={error} onRetry={() => mutate()} />}
      {isLoading && (
        <div className="flex flex-col gap-2" role="status" aria-label={t("common.loading")}>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      )}
      {data?.count === 0 && (
        <p className="py-10 text-center text-muted-foreground">
          {t(status || recommended || page > 1 ? "orders.noMatch" : filter === "review" ? "orders.reviewEmpty" : "orders.empty")}
        </p>
      )}
      {data && data.count > 0 && (
        <ul className="divide-y overflow-hidden rounded-lg border">
          {data.results.map((order) => (
            <OrderRow key={order.id} order={order} filters={params.toString()} />
          ))}
        </ul>
      )}
      {data && (data.previous || data.next) && (
        <div className="flex justify-between">
          <Button variant="outline" className="h-11" disabled={!data.previous} onClick={() => setParams({ page: String(page - 1) })}>
            {t("orders.prev")}
          </Button>
          <Button variant="outline" className="h-11" disabled={!data.next} onClick={() => setParams({ page: String(page + 1) })}>
            {t("orders.next")}
          </Button>
        </div>
      )}
    </div>
  );
}

function OrderRow({ order, filters }: { order: Order; filters: string }) {
  const { t } = useT();
  const a = order.assessment;
  const open = order.status === "assessed";
  return (
    <li>
      <Link
        href={`/orders/${order.id}${filters && `?${filters}`}`}
        className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3 -outline-offset-2 hover:bg-muted/60"
      >
        <span className="min-w-0 truncate font-medium">{order.buyer.name || t("orders.unnamed")}</span>
        <span className="text-right font-medium tabular-nums">{taka(order.price)}</span>
        <span className="min-w-0 truncate text-sm text-muted-foreground">
          {[`#${order.id}`, order.product, order.thana, order.district].filter(Boolean).join(" · ")}
        </span>
        <Badge variant="outline" className="h-6 justify-self-end">
          {open && order.final_action === "call" ? t("status.call") : t(`status.${order.status}`)}
        </Badge>
        {a && (
          <span className="col-span-2 flex flex-wrap items-center gap-2 text-sm">
            <RiskBadge level={a.risk_level} p={a.p_return} />
            {open && a.final_action === null && (
              <span className="font-medium text-primary">{t(`action.${a.recommended}`)}</span>
            )}
          </span>
        )}
      </Link>
    </li>
  );
}
