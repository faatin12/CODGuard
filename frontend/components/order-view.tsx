"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  BanknoteIcon,
  CircleDotIcon,
  ClockIcon,
  MapPinIcon,
  PackageIcon,
  PhoneIcon,
  ScaleIcon,
  ShieldAlertIcon,
  TriangleAlertIcon,
  UserRoundIcon,
} from "lucide-react";
import { toast } from "sonner";
import useSWR, { useSWRConfig } from "swr";
import { CallPanel } from "@/components/call-panel";
import { EvChart } from "@/components/ev-chart";
import { LoadError } from "@/components/load-error";
import { OrderActions } from "@/components/order-actions";
import { RiskBadge } from "@/components/risk-badge";
import { RiskGauge } from "@/components/risk-gauge";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { get, send } from "@/lib/api";
import { dateTime, taka } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { Assessment, Order, OrderEvent } from "@/lib/types";

export function OrderView() {
  const { id } = useParams<{ id: string }>();
  const filters = useSearchParams().toString(); // the list's page and filters, kept for the way back
  const { t } = useT();
  const { mutate: mutateAll } = useSWRConfig();
  const {
    data: order,
    error,
    mutate,
  } = useSWR<Order>(`/api/orders/${id}`, get, {
    // The call result reaches the server through a webhook, so ask for it while a call is on.
    refreshInterval: (latest) => (latest?.status === "calling" ? 3000 : 0),
  });

  function changed(next: Order) {
    mutate(next, { revalidate: false });
    mutateAll((key) => typeof key === "string" && key.startsWith("/api/orders?"));
  }

  // Keyed by status, so half-filled inputs do not carry over to the next step.
  const actions = order && <OrderActions key={`${order.id}-${order.status}`} order={order} onChange={changed} />;
  const callable = order && ((order.status === "assessed" && order.final_action === "call") || order.status === "calling");

  return (
    <div className="flex flex-col gap-8 animate-in fade-in-0 slide-in-from-bottom-2 duration-500">
      <Link href={filters ? `/orders?${filters}` : "/orders"} className="group -mb-4 flex h-11 w-fit items-center gap-1.5 text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeftIcon aria-hidden className="size-4 transition-transform group-hover:-translate-x-1" />
        {t("order.back")}
      </Link>

      {error && !order && <LoadError error={error} onRetry={() => mutate()} />}
      {!order && !error && <DetailSkeleton />}
      {order && (
        <>
          <Hero order={order} />
          <BuyerWarnings order={order} />
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <div className="flex min-w-0 flex-col gap-6">
              {order.assessment ? (
                <>
                  <Recommendation assessment={order.assessment} open={order.status === "assessed"} />
                  <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
                    <CardHeader>
                      <CardTitle className="text-base">{t("order.earnings")}</CardTitle>
                      <CardDescription>{t("order.earningsHint")}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <EvChart ev={order.assessment.ev} recommended={order.assessment.recommended} />
                    </CardContent>
                  </Card>
                </>
              ) : (
                <ControlNote />
              )}

              <Tabs defaultValue="details">
                <TabsList className="h-12! rounded-xl bg-muted/60 p-1">
                  <TabsTrigger value="details" className="h-full! rounded-lg px-5 data-[state=active]:shadow-sm">
                    {t("order.details")}
                  </TabsTrigger>
                  <TabsTrigger value="timeline" className="h-full! rounded-lg px-5 data-[state=active]:shadow-sm">
                    {t("timeline.title")}
                  </TabsTrigger>
                  <TabsTrigger value="call" className="h-full! rounded-lg px-5 data-[state=active]:shadow-sm">
                    {t("call.tab")}
                  </TabsTrigger>
                </TabsList>
                <Card className="mt-3 rounded-2xl shadow-sm ring-1 ring-border/60">
                  <CardContent>
                    <TabsContent value="details">
                      <Details order={order} onChange={changed} />
                    </TabsContent>
                    <TabsContent value="timeline">
                      <Timeline order={order} />
                    </TabsContent>
                    <TabsContent value="call">
                      <CallSummary order={order} />
                    </TabsContent>
                  </CardContent>
                </Card>
              </Tabs>
            </div>

            <aside className="flex flex-col gap-4 lg:sticky lg:top-20 [&>*]:rounded-2xl [&>*]:shadow-md">
              {callable ? (
                <CallPanel key={order.id} order={order} onChange={changed}>
                  {actions}
                </CallPanel>
              ) : (
                actions
              )}
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

function DetailSkeleton() {
  const { t } = useT();
  return (
    <div className="flex flex-col gap-6" role="status" aria-label={t("common.loading")}>
      <Skeleton className="h-44 rounded-lg" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-6">
          <Skeleton className="h-72 rounded-lg" />
          <Skeleton className="h-40 rounded-lg" />
        </div>
        <Skeleton className="h-64 rounded-lg" />
      </div>
    </div>
  );
}

function Hero({ order }: { order: Order }) {
  const { t, lang } = useT();
  const a = order.assessment;
  return (
    <Card className="relative overflow-hidden rounded-3xl border-0 bg-gradient-to-br from-primary/15 via-card to-card py-0 shadow-lg ring-1 ring-primary/20">
      <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-primary/15 blur-3xl" />
      <CardContent className="relative flex flex-wrap items-center gap-x-8 gap-y-6 p-6 sm:p-8">
        <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-primary to-primary/60 text-2xl font-semibold text-primary-foreground shadow-lg shadow-primary/30 ring-4 ring-card">
          {(order.buyer.name || "?").trim().charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">{order.buyer.name || t("orders.unnamed")}</h1>
            <StatusBadge status={order.status} />
          </div>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {[
              <span key="n" className="num font-medium text-foreground">{t("order.number", { id: order.id })}</span>,
              <span key="p" className="num inline-flex items-center gap-1.5"><PhoneIcon aria-hidden className="size-3.5" />{order.buyer.phone_masked}</span>,
              <span key="c" className="inline-flex items-center gap-1.5"><ClockIcon aria-hidden className="size-3.5" />{dateTime(order.created_at, lang)}</span>,
            ].map((chip) => (
              <span key={chip.key} className="rounded-full bg-background/70 px-3 py-1 ring-1 ring-border/60 backdrop-blur">
                {chip}
              </span>
            ))}
          </p>
        </div>
        <div className="flex flex-col rounded-2xl bg-background/70 px-6 py-4 ring-1 ring-border/60 backdrop-blur">
          <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">{t("order.price")}</span>
          <span className="num bg-gradient-to-b from-foreground to-foreground/70 bg-clip-text text-3xl font-semibold text-transparent">{taka(order.price)}</span>
          <span className="num text-sm text-muted-foreground">
            {t("order.profit")} {taka(order.profit)}
          </span>
        </div>
        {a && <RiskGauge level={a.risk_level} p={a.p_return} />}
      </CardContent>
    </Card>
  );
}

function Recommendation({ assessment: a, open }: { assessment: Assessment; open: boolean }) {
  const { t, lang } = useT();
  return (
    <Card className="relative overflow-hidden rounded-2xl text-base shadow-sm ring-1 ring-border/60">
      <span aria-hidden className="absolute inset-y-0 start-0 w-1.5 bg-gradient-to-b from-primary to-primary/30" />
      <CardContent className="flex flex-col gap-6 ps-8">
        <div className="flex flex-col items-start gap-2">
          <p className="text-xs font-medium tracking-wider text-muted-foreground uppercase">
            {t("order.recommended")}
          </p>
          <p className="text-3xl leading-tight font-semibold tracking-tight">{t(`action.${a.recommended}`)}</p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>{t("order.returnChance")}</span>
            <RiskBadge level={a.risk_level} p={a.p_return} />
          </div>
        </div>

        {a.uncertain && a.final_action === null && open && (
          <Alert className="border-warning/50 bg-warning/15 text-foreground">
            <ScaleIcon aria-hidden />
            <AlertTitle>{t("order.uncertain")}</AlertTitle>
            <AlertDescription className="text-foreground/80">{t("order.uncertainText")}</AlertDescription>
          </Alert>
        )}

        <section className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">{t("order.why")}</h2>
          <ul className="flex flex-col gap-2">
            {a.reasons.map((reason) => {
              const raises = reason.code.endsWith("_up");
              const Icon = raises ? ArrowUpIcon : ArrowDownIcon;
              return (
                <li key={reason.code} className="flex items-start gap-3 rounded-xl bg-muted/40 p-3.5 ring-1 ring-border/50 transition-colors hover:bg-muted/70">
                  <span className={`grid size-8 shrink-0 place-items-center rounded-lg ${raises ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}>
                    <Icon aria-hidden className="size-4" />
                  </span>
                  <span>
                    {reason[lang]}
                    <span className="block text-sm text-muted-foreground">{t(raises ? "order.raises" : "order.lowers")}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </CardContent>
    </Card>
  );
}

function BuyerWarnings({ order }: { order: Order }) {
  const { t } = useT();
  const { prior_delivered: delivered, prior_returns: returns, blocked_by_seller: blocked } = order.buyer;
  if (!blocked && returns < 2) return null;
  return (
    <div className="flex flex-col gap-3">
      {blocked && (
        <Alert variant="destructive" className="border-destructive/40 bg-destructive/10 text-foreground">
          <ShieldAlertIcon aria-hidden />
          <AlertTitle>{t("order.blockedTitle")}</AlertTitle>
          <AlertDescription className="text-foreground/80">{t("order.blockedText")}</AlertDescription>
        </Alert>
      )}
      {returns >= 2 && (
        <Alert className="border-warning/50 bg-warning/15 text-foreground">
          <TriangleAlertIcon aria-hidden />
          <AlertTitle>{t("order.repeatReturnsTitle")}</AlertTitle>
          <AlertDescription className="text-foreground/80">
            {t("order.repeatReturnsText", { returns, total: delivered + returns })}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function ControlNote() {
  const { t } = useT();
  return (
    <Alert className="border-info/40 bg-info/10 py-4 text-foreground">
      <ScaleIcon aria-hidden />
      <AlertTitle className="text-base">{t("order.control")}</AlertTitle>
      <AlertDescription className="text-foreground/80">{t("order.controlText")}</AlertDescription>
    </Alert>
  );
}

function Details({ order, onChange }: { order: Order; onChange: (next: Order) => void }) {
  const { t, lang, errorText } = useT();
  const [busy, setBusy] = useState(false);
  const { prior_delivered: delivered, prior_returns: returns, blocked_by_seller: blocked } = order.buyer;

  async function toggleBlock() {
    setBusy(true);
    try {
      const res = await send<{ id: number; blocked_by_seller: boolean }>(`/api/buyers/${order.buyer.id}/block`, {
        blocked: !blocked,
      });
      onChange({ ...order, buyer: { ...order.buyer, blocked_by_seller: res.blocked_by_seller } });
      toast.success(t("order.saved"));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }
  const rows: [React.ReactNode, string, string, boolean?][] = [
    [<UserRoundIcon key="u" />, t("field.name"), order.buyer.name || t("orders.unnamed")],
    [<PhoneIcon key="p" />, t("field.phone"), order.buyer.phone_masked, true],
    [<CircleDotIcon key="h" />, t("order.history"), delivered + returns > 0 ? t("order.historyText", { delivered, returns }) : t("order.historyNone")],
    [<MapPinIcon key="a" />, t("field.address"), order.address_raw || "—"],
    [<PackageIcon key="pr" />, t("field.product"), `${order.product || "—"}${order.quantity > 1 ? ` × ${order.quantity}` : ""}`],
    [<BanknoteIcon key="pc" />, t("order.price"), taka(order.price), true],
    [<BanknoteIcon key="pf" />, t("order.profit"), taka(order.profit), true],
    [<ClockIcon key="c" />, t("order.created"), dateTime(order.created_at, lang)],
  ];
  if (order.final_action) rows.push([<CircleDotIcon key="f" />, t("order.yourChoice"), t(`action.${order.final_action}`)]);
  if (order.advance_payment_id) rows.push([<BanknoteIcon key="adv" />, t("order.paymentId"), order.advance_payment_id, true]);

  return (
    <div className="flex flex-col gap-4">
      <dl className="flex flex-col divide-y">
        {rows.map(([icon, label, value, mono]) => (
          <div key={label} className="grid grid-cols-[8.5rem_1fr] items-start gap-3 py-3 first:pt-0 last:pb-0">
            <dt className="flex items-center gap-2 text-sm text-muted-foreground [&_svg]:size-4 [&_svg]:shrink-0">
              {icon}
              {label}
            </dt>
            <dd className={`min-w-0 wrap-break-word ${mono ? "num" : ""}`}>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="border-t pt-4">
        <Button type="button" variant="outline" className="h-11 gap-2" loading={busy} onClick={toggleBlock}>
          <ShieldAlertIcon aria-hidden />
          {t(blocked ? "order.unblockBuyer" : "order.blockBuyer")}
        </Button>
      </div>
    </div>
  );
}

function eventLabel(event: OrderEvent, t: ReturnType<typeof useT>["t"]): string {
  switch (event.type) {
    case "created":
      return t("timeline.created");
    case "assessed":
      return event.detail ? t("timeline.assessed", { action: t(`action.${event.detail as "ship" | "call" | "advance"}`) }) : t("timeline.created");
    case "decided":
      return event.detail ? t("timeline.decided", { action: t(`action.${event.detail as "ship" | "call" | "advance"}`) }) : t("timeline.created");
    case "overridden":
      return event.detail ? t("timeline.overridden", { action: t(`action.${event.detail as "ship" | "call" | "advance"}`) }) : t("timeline.created");
    case "call_started":
      return t("timeline.callStarted");
    case "call_ended":
      return event.detail
        ? t("timeline.callEnded", {
            outcome: t(`outcome.${event.detail as "confirmed" | "cancelled" | "wrong_address" | "no_answer" | "unclear"}`),
          })
        : t("timeline.callStarted");
    case "advance_requested":
      return t("timeline.advanceAsked");
    case "advance_paid":
      return event.detail ? `${t("timeline.advancePaid")} (${event.detail})` : t("timeline.advancePaid");
    case "shipped":
      return t("timeline.shipped");
    case "outcome":
      return event.detail === "returned" ? t("timeline.returned") : t("timeline.delivered");
    case "cancelled":
      return t("timeline.cancelled");
  }
}

function Timeline({ order }: { order: Order }) {
  const { t, lang } = useT();
  const events = order.events ?? [];

  if (events.length === 0)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ClockIcon aria-hidden />
          </EmptyMedia>
          <EmptyTitle>{t("timeline.empty")}</EmptyTitle>
          <EmptyDescription>{t("timeline.emptyText")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );

  return (
    <ol className="flex flex-col border-s-2 border-border">
      {events.map((event, i) => {
        const last = i === events.length - 1;
        return (
          <li key={`${event.type}-${i}`} className="relative ps-5 pb-4 last:pb-0">
            <span
              aria-hidden
              className={`absolute top-1.5 -start-[7px] size-3 rounded-full ring-4 ring-card ${last ? "bg-primary" : "bg-muted-foreground/50"}`}
            />
            <p className={last ? "font-semibold" : ""}>{eventLabel(event, t)}</p>
            {event.at && <p className="num text-sm text-muted-foreground">{dateTime(event.at, lang)}</p>}
          </li>
        );
      })}
    </ol>
  );
}

function CallSummary({ order }: { order: Order }) {
  const { t } = useT();
  const call = order.latest_call;
  if (!call)
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PhoneIcon aria-hidden />
          </EmptyMedia>
          <EmptyTitle>{t("call.none")}</EmptyTitle>
          <EmptyDescription>{t("call.noneText")}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  return (
    <dl className="flex flex-col divide-y">
      <div className="grid grid-cols-[8.5rem_1fr] gap-3 py-3 first:pt-0">
        <dt className="text-sm text-muted-foreground">{t("call.mode")}</dt>
        <dd>{call.mode === "web" ? t("call.web") : t("call.phone")}</dd>
      </div>
      <div className="grid grid-cols-[8.5rem_1fr] gap-3 py-3">
        <dt className="text-sm text-muted-foreground">{t("order.callResult")}</dt>
        <dd>{call.outcome ? t(`outcome.${call.outcome}`) : t("call.waiting")}</dd>
      </div>
      {call.corrected_address && (
        <div className="grid grid-cols-[8.5rem_1fr] gap-3 py-3 last:pb-0">
          <dt className="text-sm text-muted-foreground">{t("field.address")}</dt>
          <dd className="wrap-break-word">{call.corrected_address}</dd>
        </div>
      )}
    </dl>
  );
}
