"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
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

export default function OrdersPage() {
  return (
    <Suspense>
      <Orders />
    </Suspense>
  );
}

function Orders() {
  const { t } = useT();
  const [filter, setFilter] = useState<Filter>(useSearchParams().get("review") === "1" ? "review" : "all");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const { data, error, isLoading, mutate } = useSWR<Page<Order>>(
    `/api/orders?page=${page}${filter === "review" ? "&review=1" : ""}${status ? `&status=${status}` : ""}`,
    get,
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t("orders.title")}</h1>
        <Tabs
          value={filter}
          onValueChange={(value) => {
            setFilter(value as Filter);
            setPage(1);
          }}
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
      <select
        aria-label={t("orders.status")}
        className="h-11 self-start rounded-md border bg-background px-3"
        value={status}
        onChange={(e) => {
          setStatus(e.target.value);
          setPage(1);
        }}
      >
        <option value="">{t("orders.anyStatus")}</option>
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {t(`status.${s}`)}
          </option>
        ))}
      </select>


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
          {t(filter === "review" ? "orders.reviewEmpty" : "orders.empty")}
        </p>
      )}
      {data && data.count > 0 && (
        <ul className="divide-y overflow-hidden rounded-lg border">
          {data.results.map((order) => (
            <OrderRow key={order.id} order={order} />
          ))}
        </ul>
      )}
      {data && (data.previous || data.next) && (
        <div className="flex justify-between">
          <Button variant="outline" className="h-11" disabled={!data.previous} onClick={() => setPage(page - 1)}>
            {t("orders.prev")}
          </Button>
          <Button variant="outline" className="h-11" disabled={!data.next} onClick={() => setPage(page + 1)}>
            {t("orders.next")}
          </Button>
        </div>
      )}
    </div>
  );
}

function OrderRow({ order }: { order: Order }) {
  const { t } = useT();
  const a = order.assessment;
  const open = order.status === "assessed";
  return (
    <li>
      <Link
        href={`/orders/${order.id}`}
        className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 px-4 py-3 -outline-offset-2 hover:bg-muted/60"
      >
        <span className="min-w-0 truncate font-medium">{order.buyer.name || t("orders.unnamed")}</span>
        <span className="text-right font-medium tabular-nums">{taka(order.price)}</span>
        <span className="min-w-0 truncate text-sm text-muted-foreground">
          {[`#${order.id}`, order.product, order.thana, order.district].filter(Boolean).join(" · ")}
        </span>
        <Badge variant="outline" className="h-6 justify-self-end">
          {open && a?.final_action === "call" ? t("status.call") : t(`status.${order.status}`)}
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
