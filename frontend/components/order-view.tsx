"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowDownIcon, ArrowLeftIcon, ArrowUpIcon, ScaleIcon } from "lucide-react";
import useSWR, { useSWRConfig } from "swr";
import { CallPanel } from "@/components/call-panel";
import { EvChart } from "@/components/ev-chart";
import { LoadError } from "@/components/load-error";
import { OrderActions } from "@/components/order-actions";
import { RiskBadge } from "@/components/risk-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { get } from "@/lib/api";
import { dateTime, taka } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { Assessment, Order } from "@/lib/types";

export function OrderView() {
  const { id } = useParams<{ id: string }>();
  const filters = useSearchParams().toString(); // the list's filters, kept for the way back
  const { t } = useT();
  const { mutate: mutateAll } = useSWRConfig();
  const { data: order, error, mutate } = useSWR<Order>(`/api/orders/${id}`, get, {
    // The call result reaches the server through a webhook, so ask for it while a call is on.
    refreshInterval: (latest) => (latest?.status === "calling" ? 3000 : 0),
  });

  function changed(next: Order) {
    mutate(next, { revalidate: false });
    mutateAll((key) => typeof key === "string" && key.startsWith("/api/orders?"));
  }

  // Keyed by status, so half-filled inputs do not carry over to the next step.
  const actions = order && <OrderActions key={`${order.id}-${order.status}`} order={order} onChange={changed} />;
  const callable =
    order && ((order.status === "assessed" && order.final_action === "call") || order.status === "calling");

  return (
    <div className="@container flex flex-col gap-5">
      <div className="flex flex-col items-start">
        <Link
          href={filters ? `/orders?${filters}` : "/orders"}
          className="flex h-11 items-center gap-1.5 text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon aria-hidden className="size-4" />
          {t("order.back")}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold">{t("order.number", { id })}</h1>
          {order && (
            <Badge variant="outline" className="h-6">
              {t(`status.${order.status}`)}
            </Badge>
          )}
        </div>
      </div>

      {error && !order && <LoadError error={error} onRetry={() => mutate()} />}
      {!order && !error && <Skeleton className="h-96" />}
      {order && (
        <div className="grid items-start gap-6 @2xl:grid-cols-[3fr_2fr] @2xl:gap-8">
          <div className="flex min-w-0 flex-col gap-6">
            {order.assessment ? (
              <Recommendation assessment={order.assessment} open={order.status === "assessed"} />
            ) : (
              <ControlNote />
            )}
            {callable ? (
              <CallPanel key={order.id} order={order} onChange={changed}>
                {actions}
              </CallPanel>
            ) : (
              actions
            )}
          </div>
          <Details order={order} />
        </div>
      )}
    </div>
  );
}

function Recommendation({ assessment: a, open }: { assessment: Assessment; open: boolean }) {
  const { t, lang } = useT();
  return (
    <Card className="text-base">
      <CardContent className="flex flex-col gap-6">
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-muted-foreground">{t("order.recommended")}</p>
          <p className="text-3xl leading-tight font-bold text-primary">{t(`action.${a.recommended}`)}</p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>{t("order.returnChance")}</span>
            <RiskBadge level={a.risk_level} p={a.p_return} />
          </div>
        </div>

        {a.uncertain && a.final_action === null && open && (
          <Alert className="border-amber-300 bg-amber-50 text-amber-950">
            <ScaleIcon aria-hidden />
            <AlertTitle>{t("order.uncertain")}</AlertTitle>
            <AlertDescription className="text-amber-950">{t("order.uncertainText")}</AlertDescription>
          </Alert>
        )}

        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">{t("order.why")}</h2>
          <ul className="flex flex-col gap-2">
            {a.reasons.map((reason) => {
              const raises = reason.code.endsWith("_up");
              const Icon = raises ? ArrowUpIcon : ArrowDownIcon;
              return (
                <li key={reason.code} className="flex items-start gap-2">
                  <Icon
                    aria-hidden
                    className={`mt-1 size-4 shrink-0 ${raises ? "text-red-700" : "text-emerald-700"}`}
                  />
                  <span>
                    {reason[lang]}
                    <span className="block text-sm text-muted-foreground">
                      {t(raises ? "order.raises" : "order.lowers")}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="flex flex-col gap-3">
          <div>
            <h2 className="font-semibold">{t("order.earnings")}</h2>
            <p className="text-sm text-muted-foreground">{t("order.earningsHint")}</p>
          </div>
          <EvChart ev={a.ev} recommended={a.recommended} />
        </section>
      </CardContent>
    </Card>
  );
}

function ControlNote() {
  const { t } = useT();
  return (
    <div className="rounded-lg border p-4">
      <h2 className="font-semibold">{t("order.control")}</h2>
      <p className="text-muted-foreground">{t("order.controlText")}</p>
    </div>
  );
}

function Details({ order }: { order: Order }) {
  const { t, lang } = useT();
  const { prior_delivered: delivered, prior_returns: returns } = order.buyer;
  const rows: [string, string][] = [
    [t("field.name"), order.buyer.name || t("orders.unnamed")],
    [t("field.phone"), order.buyer.phone_masked],
    [
      t("order.history"),
      delivered + returns > 0 ? t("order.historyText", { delivered, returns }) : t("order.historyNone"),
    ],
    [t("field.address"), order.address_raw || "—"],
    [t("field.product"), `${order.product || "—"}${order.quantity > 1 ? ` × ${order.quantity}` : ""}`],
    [t("order.price"), taka(order.price)],
    [t("order.profit"), taka(order.profit)],
    [t("order.created"), dateTime(order.created_at, lang)],
  ];
  if (order.final_action) {
    rows.push([t("order.yourChoice"), t(`action.${order.final_action}`)]);
  }
  if (order.advance_payment_id) rows.push([t("order.paymentId"), order.advance_payment_id]);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{t("order.details")}</h2>
      <dl className="flex flex-col divide-y border-y">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[7.5rem_1fr] gap-3 py-2">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="min-w-0 wrap-break-word">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
