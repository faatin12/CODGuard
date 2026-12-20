"use client";

import { useState } from "react";
import { toast } from "sonner";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { get, send } from "@/lib/api";
import { ApiError } from "@/lib/api";
import { setStatusLocally } from "@/lib/mock-status";
import { callCount } from "@/lib/mock-calls";
import { useT } from "@/lib/i18n";
import type { Action, Order, SellerSettings } from "@/lib/types";

const ACTIONS: Action[] = ["ship", "call", "advance"];

type Run = (path: string, body: unknown) => Promise<void>;
type PanelProps = { busy: boolean; run: Run };

/** What the seller can do next, depending on where the order is. */
export function OrderActions({
  order,
  onChange,
}: {
  order: Order;
  onChange: (order: Order) => void;
}) {
  const { t, errorText } = useT();
  const [busy, setBusy] = useState(false);

  const run: Run = async (path, body) => {
    setBusy(true);
    try {
      onChange(await send<Order>(`/api/orders/${order.id}/${path}`, body));
      toast.success(t("order.saved"));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };
  const panel = { busy, run };

  async function fixOutcome(outcome: "delivered" | "returned") {
    setBusy(true);
    try {
      let next: Order;
      try {
        next = await send<Order>(`/api/orders/${order.id}/outcome`, {
          outcome,
        });
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== "order_closed")
          throw error;
        next = setStatusLocally(order, outcome); // the API does not allow a change yet
      }
      onChange(next);
      toast.success(t("order.saved"));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setBusy(true);
    try {
      let next: Order;
      try {
        next = await send<Order>(`/api/orders/${order.id}/cancel`);
      } catch (error) {
        if (!(error instanceof ApiError) || ![404, 405].includes(error.status))
          throw error;
        next = setStatusLocally(order, "cancelled"); // endpoint not built yet
      }
      onChange(next);
      toast.success(t("order.cancelled"));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const body = (() => {
    switch (order.status) {
      case "new":
      case "assessed":
        return (
          <div className="flex flex-col gap-5">
            <CallResult order={order} {...panel} />
            {order.assessment?.final_action === "call" ? (
              <AfterCall
                orderId={order.id}
                called={order.latest_call !== null}
                failed={
                  order.latest_call?.outcome === "no_answer" ||
                  order.latest_call?.outcome === "unclear"
                }
                {...panel}
              />
            ) : (
              <Decide order={order} {...panel} />
            )}
          </div>
        );
      case "calling":
        return <Calling {...panel} />;
      case "awaiting_advance":
        return <Advance {...panel} />;
      case "shipped":
        return <Outcome {...panel} />;
      default:
        return null; // delivered, returned, cancelled: the status badge says it all
    }
  })();
  if (order.status === "delivered" || order.status === "returned") {
    const other = order.status === "delivered" ? "returned" : "delivered";
    return (
      <Button
        variant="ghost"
        className="h-11 self-start text-muted-foreground"
        disabled={busy}
        onClick={() => fixOutcome(other)}
      >
        {t("order.fixOutcome", { status: t(`status.${other}`) })}
      </Button>
    );
  }
  if (order.status === "cancelled") return body;
  return (
    <div className="flex flex-col gap-5">
      {body}
      <CancelOrder busy={busy} onConfirm={cancel} />
    </div>
  );
}

// Irreversible, so it is a ghost button that asks once more.
function CancelOrder({
  busy,
  onConfirm,
}: {
  busy: boolean;
  onConfirm: () => void;
}) {
  const { t } = useT();
  const [ask, setAsk] = useState(false);
  if (!ask)
    return (
      <Button
        variant="ghost"
        className="h-11 self-start text-muted-foreground"
        onClick={() => setAsk(true)}
      >
        {t("order.cancel")}
      </Button>
    );
  return (
    <div role="alert" className="flex flex-col gap-3 rounded-lg bg-muted p-4">
      <p>{t("order.cancelAsk")}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="destructive"
          className="h-11"
          disabled={busy}
          onClick={onConfirm}
        >
          {t("order.cancelYes")}
        </Button>
        <Button variant="ghost" className="h-11" onClick={() => setAsk(false)}>
          {t("order.cancelNo")}
        </Button>
      </div>
    </div>
  );
}

function Heading({ title, text }: { title: string; text?: string }) {
  return (
    <div>
      <h2 className="text-lg font-semibold">{title}</h2>
      {text && <p className="text-muted-foreground">{text}</p>}
    </div>
  );
}

function Decide({ order, busy, run }: PanelProps & { order: Order }) {
  const { t } = useT();
  const [other, setOther] = useState<Action | null>(null);
  const [note, setNote] = useState("");
  const recommended = order.assessment?.recommended;
  const options = recommended
    ? [recommended, ...ACTIONS.filter((a) => a !== recommended)]
    : ACTIONS;

  return (
    <section className="flex flex-col gap-3">
      <Heading title={t("order.decide")} />
      <div className="flex flex-col gap-2">
        {options.map((action) => (
          <Button
            key={action}
            variant={action === recommended ? "default" : "outline"}
            className="h-11 text-base"
            disabled={busy}
            onClick={() => {
              // Going against the recommendation first asks for an optional reason.
              if (recommended && action !== recommended) setOther(action);
              else run("decision", { action });
            }}
          >
            {t(`action.${action}`)}
          </Button>
        ))}
      </div>
      {other && (
        <form
          className="flex flex-col gap-3 rounded-lg bg-muted p-4"
          onSubmit={(e) => {
            e.preventDefault();
            run("decision", { action: other, note });
          }}
        >
          <Label htmlFor="note">{t("order.noteLabel")}</Label>
          <Input
            id="note"
            autoFocus
            maxLength={300}
            className="h-11 bg-background"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="h-11" disabled={busy}>
              {t("order.confirmAction", { action: t(`action.${other}`) })}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              onClick={() => setOther(null)}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}

function AfterCall({
  called,
  failed,
  orderId,
  busy,
  run,
}: PanelProps & { called: boolean; failed?: boolean; orderId?: number }) {
  const { t } = useT();
  return (
    <section className="flex flex-col gap-3">
      {called ? (
        <Heading
          title={t("order.decide")}
          text={
            failed
              ? `${t("order.tried")} ${t("order.triedCount", { n: Math.max(1, orderId ? callCount(orderId) : 1) })}`
              : undefined
          }
        />
      ) : (
        <Heading title={t("order.callTitle")} text={t("order.callText")} />
      )}
      <div className="flex flex-col gap-2">
        <Button
          className="h-11 text-base"
          disabled={busy}
          onClick={() => run("decision", { action: "ship" })}
        >
          {t("action.ship")}
        </Button>
        <Button
          variant="outline"
          className="h-11 text-base"
          disabled={busy}
          onClick={() => run("decision", { action: "advance" })}
        >
          {t("action.advance")}
        </Button>
      </div>
    </section>
  );
}

function Calling({ busy, run }: PanelProps) {
  const { t } = useT();
  const [manual, setManual] = useState(false);
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="status">{t("order.calling")}</p>
      {manual ? (
        <AfterCall called busy={busy} run={run} />
      ) : (
        <Button
          variant="ghost"
          className="h-11"
          onClick={() => setManual(true)}
        >
          {t("call.manual")}
        </Button>
      )}
    </div>
  );
}

function CallResult({ order, busy, run }: PanelProps & { order: Order }) {
  const { t } = useT();
  const call = order.latest_call;
  if (!call?.outcome) return null;
  const address = call.corrected_address;
  return (
    <section className="flex flex-col items-start gap-2">
      <Heading
        title={t("order.callResult")}
        text={t(`outcome.${call.outcome}`)}
      />
      {address && address !== order.address_raw && (
        <>
          <p className="font-medium">{address}</p>
          <Button
            variant="outline"
            className="h-11"
            disabled={busy}
            onClick={() => run("address", { address })}
          >
            {t("order.acceptAddress")}
          </Button>
        </>
      )}
    </section>
  );
}

function Advance({ busy, run }: PanelProps) {
  const { t, errorText } = useT();
  const { data: settings, error } = useSWR<SellerSettings>(
    "/api/seller/settings",
    get,
  );
  const [paymentId, setPaymentId] = useState("");
  const message = settings
    ? t("order.advanceMessage", {
        shop: settings.shop_name,
        amount: Math.round(settings.advance_amount),
      })
    : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      toast.success(t("order.copied"));
    } catch {
      toast.error(t("order.copyFailed"));
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <Heading title={t("order.advanceTitle")} />
      {error && <p role="alert">{errorText(error)}</p>}
      {message && (
        <div className="flex flex-col items-start gap-3 rounded-lg bg-muted p-4">
          {/* Always Bangla: this is what the buyer reads. */}
          <p lang="bn">{message}</p>
          <Button variant="outline" className="h-11" onClick={copy}>
            {t("order.copy")}
          </Button>
        </div>
      )}
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run("advance", { payment_id: paymentId.trim() });
        }}
      >
        <Label htmlFor="payment">{t("order.paymentId")}</Label>
        <Input
          id="payment"
          required
          maxLength={100}
          className="h-11"
          value={paymentId}
          onChange={(e) => setPaymentId(e.target.value)}
        />
        <Button
          type="submit"
          className="h-11 text-base"
          disabled={busy || !paymentId.trim()}
        >
          {t("order.savePayment")}
        </Button>
      </form>
      <Button
        variant="ghost"
        className="h-11 self-start"
        disabled={busy}
        onClick={() => run("decision", { action: "ship" })}
      >
        {t("order.shipAnyway")}
      </Button>
    </section>
  );
}

function Outcome({ busy, run }: PanelProps) {
  const { t } = useT();
  return (
    <section className="flex flex-col gap-3">
      <Heading title={t("order.shippedTitle")} text={t("order.shippedText")} />
      <div className="grid grid-cols-2 gap-3">
        <Button
          variant="outline"
          className="h-11 text-base"
          disabled={busy}
          onClick={() => run("outcome", { outcome: "delivered" })}
        >
          {t("order.delivered")}
        </Button>
        <Button
          variant="outline"
          className="h-11 text-base"
          disabled={busy}
          onClick={() => run("outcome", { outcome: "returned" })}
        >
          {t("order.returned")}
        </Button>
      </div>
    </section>
  );
}
