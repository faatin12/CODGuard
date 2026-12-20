"use client";

import { useState } from "react";
import {
  BanIcon,
  CheckCircle2Icon,
  CopyIcon,
  PackageCheckIcon,
  PhoneCallIcon,
  RotateCcwIcon,
  SendIcon,
  TruckIcon,
  Undo2Icon,
} from "lucide-react";
import { toast } from "sonner";
import useSWR from "swr";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, get, send } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { callCount } from "@/lib/mock-calls";
import { setStatusLocally } from "@/lib/mock-status";
import type { Action, Order, SellerSettings } from "@/lib/types";

const ACTIONS: Action[] = ["ship", "call", "advance"];

/** `busy` is the key of the request in flight (or null), so only the pressed button shows a spinner. */
type Run = (path: string, body: unknown) => Promise<boolean>;
type PanelProps = { busy: string | null; run: Run };
const key = (path: string, action?: string) => `${path}:${action ?? ""}`;

/** What the seller can do next, depending on where the order is. */
export function OrderActions({ order, onChange }: { order: Order; onChange: (order: Order) => void }) {
  const { t, errorText } = useT();
  const [busy, setBusy] = useState<string | null>(null);

  const run: Run = async (path, body) => {
    const b = body as { action?: string; outcome?: string } | undefined;
    setBusy(key(path, b?.action ?? b?.outcome));
    try {
      onChange(await send<Order>(`/api/orders/${order.id}/${path}`, body));
      toast.success(t("order.saved"));
      return true;
    } catch (error) {
      toast.error(errorText(error));
      return false;
    } finally {
      setBusy(null);
    }
  };
  const panel = { busy, run };

  async function fixOutcome(outcome: "delivered" | "returned") {
    setBusy("fix");
    try {
      let next: Order;
      try {
        next = await send<Order>(`/api/orders/${order.id}/outcome`, { outcome });
      } catch (error) {
        if (!(error instanceof ApiError) || error.code !== "order_closed") throw error;
        next = setStatusLocally(order, outcome); // the API does not allow a change yet
      }
      onChange(next);
      toast.success(t("order.saved"));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(null);
    }
  }

  async function cancel() {
    setBusy("cancel");
    try {
      let next: Order;
      try {
        next = await send<Order>(`/api/orders/${order.id}/cancel`);
      } catch (error) {
        if (!(error instanceof ApiError) || ![404, 405].includes(error.status)) throw error;
        next = setStatusLocally(order, "cancelled"); // endpoint not built yet
      }
      onChange(next);
      toast.success(t("order.cancelled"));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(null);
    }
  }

  if (order.status === "delivered" || order.status === "returned") {
    const other = order.status === "delivered" ? "returned" : "delivered";
    return (
      <Card>
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2Icon aria-hidden className="size-5 text-primary" />
            {t(`status.${order.status}`)}
          </div>
          <Confirm
            trigger={
              <Button variant="ghost" className="h-11 w-full justify-start gap-2 text-muted-foreground">
                <Undo2Icon aria-hidden />
                {t("order.fixOutcome", { status: t(`status.${other}`) })}
              </Button>
            }
            title={t("order.fixOutcome", { status: t(`status.${other}`) })}
            text={t("order.fixAsk", { status: t(`status.${other}`) })}
            confirm={t("common.confirm")}
            loading={busy === "fix"}
            onConfirm={() => fixOutcome(other)}
          />
        </CardContent>
      </Card>
    );
  }
  if (order.status === "cancelled")
    return (
      <Card>
        <CardContent className="flex items-center gap-2 font-semibold text-muted-foreground">
          <BanIcon aria-hidden className="size-5" />
          {t("status.cancelled")}
        </CardContent>
      </Card>
    );

  const body = (() => {
    switch (order.status) {
      case "new":
      case "assessed":
        return (
          <>
            <CallResult order={order} {...panel} />
            {order.assessment?.final_action === "call" ? (
              <AfterCall
                orderId={order.id}
                called={order.latest_call !== null}
                failed={order.latest_call?.outcome === "no_answer" || order.latest_call?.outcome === "unclear"}
                {...panel}
              />
            ) : (
              <Decide order={order} {...panel} />
            )}
          </>
        );
      case "calling":
        return <Calling {...panel} />;
      case "awaiting_advance":
        return <Advance {...panel} />;
      case "shipped":
        return <Outcome {...panel} />;
      default:
        return null;
    }
  })();

  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        {body}
        <Confirm
          trigger={
            <Button variant="ghost" className="h-11 w-full justify-start gap-2 text-muted-foreground hover:text-destructive">
              <BanIcon aria-hidden />
              {t("order.cancel")}
            </Button>
          }
          title={t("order.cancel")}
          text={t("order.cancelAsk")}
          confirm={t("order.cancelYes")}
          cancel={t("order.cancelNo")}
          destructive
          loading={busy === "cancel"}
          onConfirm={cancel}
        />
      </CardContent>
    </Card>
  );
}

/** A confirmation modal: the trigger button opens it, and it stays open (with a spinner) until the request ends. */
function Confirm({
  trigger,
  title,
  text,
  confirm,
  cancel,
  destructive,
  loading,
  onConfirm,
}: {
  trigger: React.ReactElement;
  title: string;
  text: string;
  confirm: string;
  cancel?: string;
  destructive?: boolean;
  loading: boolean;
  onConfirm: () => Promise<unknown> | void;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={(o) => !loading && setOpen(o)}>
      <AlertDialogTrigger render={trigger} />
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia className={destructive ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"}>
            {destructive ? <BanIcon aria-hidden /> : <RotateCcwIcon aria-hidden />}
          </AlertDialogMedia>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{text}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11" disabled={loading}>
            {cancel ?? t("common.cancel")}
          </AlertDialogCancel>
          <Button
            variant={destructive ? "destructive" : "default"}
            className="h-11"
            loading={loading}
            onClick={async () => {
              await onConfirm();
              setOpen(false);
            }}
          >
            {confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Heading({ title, text }: { title: string; text?: string }) {
  return (
    <CardHeader className="p-0">
      <CardTitle className="text-base">{title}</CardTitle>
      {text && <CardDescription>{text}</CardDescription>}
    </CardHeader>
  );
}

function Decide({ order, busy, run }: PanelProps & { order: Order }) {
  const { t } = useT();
  const [other, setOther] = useState<Action | null>(null);
  const [note, setNote] = useState("");
  const recommended = order.assessment?.recommended;
  const options = recommended ? [recommended, ...ACTIONS.filter((a) => a !== recommended)] : ACTIONS;

  return (
    <section className="flex flex-col gap-3">
      <Heading title={t("order.decide")} />
      <div className="flex flex-col gap-2">
        {options.map((action) => (
          <Button
            key={action}
            variant={action === recommended ? "default" : "outline"}
            className="h-11 gap-2 text-base"
            loading={busy === key("decision", action)}
            disabled={busy !== null}
            onClick={() => {
              // Going against the recommendation first asks for an optional reason.
              if (recommended && action !== recommended) setOther(action);
              else run("decision", { action });
            }}
          >
            {action === "ship" ? <TruckIcon aria-hidden /> : action === "call" ? <PhoneCallIcon aria-hidden /> : <SendIcon aria-hidden />}
            {t(`action.${action}`)}
          </Button>
        ))}
      </div>
      <Dialog open={other !== null} onOpenChange={(o) => !o && busy === null && setOther(null)}>
        <DialogContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault();
              if (other && (await run("decision", { action: other, note }))) setOther(null);
            }}
          >
            <DialogHeader>
              <DialogTitle>{other && t("order.confirmAction", { action: t(`action.${other}`) })}</DialogTitle>
              <DialogDescription>{t("order.overrideText")}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="note">{t("order.noteLabel")}</Label>
              <Input id="note" autoFocus maxLength={300} className="h-11" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" className="h-11" disabled={busy !== null} onClick={() => setOther(null)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" className="h-11" loading={busy === key("decision", other ?? "")}>
                {other && t("order.confirmAction", { action: t(`action.${other}`) })}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function AfterCall({ called, failed, orderId, busy, run }: PanelProps & { called: boolean; failed?: boolean; orderId?: number }) {
  const { t } = useT();
  return (
    <section className="flex flex-col gap-3">
      {called ? (
        <Heading
          title={t("order.decide")}
          text={failed ? `${t("order.tried")} ${t("order.triedCount", { n: Math.max(1, orderId ? callCount(orderId) : 1) })}` : undefined}
        />
      ) : (
        <Heading title={t("order.callTitle")} text={t("order.callText")} />
      )}
      <div className="flex flex-col gap-2">
        <Button
          className="h-11 gap-2 text-base"
          loading={busy === key("decision", "ship")}
          disabled={busy !== null}
          onClick={() => run("decision", { action: "ship" })}
        >
          <TruckIcon aria-hidden />
          {t("action.ship")}
        </Button>
        <Button
          variant="outline"
          className="h-11 gap-2 text-base"
          loading={busy === key("decision", "advance")}
          disabled={busy !== null}
          onClick={() => run("decision", { action: "advance" })}
        >
          <SendIcon aria-hidden />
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
      <p role="status" className="text-muted-foreground">
        {t("order.calling")}
      </p>
      {manual ? (
        <AfterCall called busy={busy} run={run} />
      ) : (
        <Button variant="outline" className="h-11" onClick={() => setManual(true)}>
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
    <section className="flex flex-col items-start gap-3 rounded-lg bg-muted/60 p-3">
      <Heading title={t("order.callResult")} text={t(`outcome.${call.outcome}`)} />
      {address && address !== order.address_raw && (
        <>
          <p className="font-medium">{address}</p>
          <Button variant="outline" className="h-11" loading={busy === key("address")} disabled={busy !== null} onClick={() => run("address", { address })}>
            {t("order.acceptAddress")}
          </Button>
        </>
      )}
    </section>
  );
}

/** The advance steps live in a modal: copy the message, then record the payment ID. */
function Advance({ busy, run }: PanelProps) {
  const { t, errorText } = useT();
  const { data: settings, error } = useSWR<SellerSettings>("/api/seller/settings", get);
  const [open, setOpen] = useState(false);
  const [paymentId, setPaymentId] = useState("");
  const message = settings ? t("order.advanceMessage", { shop: settings.shop_name, amount: Math.round(settings.advance_amount) }) : "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      toast.success(t("order.copied"));
    } catch {
      toast.error(t("order.copyFailed"));
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <Heading title={t("order.advanceTitle")} text={t("order.advanceText")} />
      <Button className="h-11 gap-2 text-base" onClick={() => setOpen(true)}>
        <SendIcon aria-hidden />
        {t("order.advanceOpen")}
      </Button>
      <Button
        variant="ghost"
        className="h-11 justify-start"
        loading={busy === key("decision", "ship")}
        disabled={busy !== null}
        onClick={() => run("decision", { action: "ship" })}
      >
        {t("order.shipAnyway")}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("order.advanceTitle")}</DialogTitle>
            <DialogDescription>{t("order.advanceText")}</DialogDescription>
          </DialogHeader>
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{errorText(error)}</AlertDescription>
            </Alert>
          )}
          {message && (
            <div className="flex flex-col items-start gap-3 rounded-lg bg-muted p-4">
              {/* Always Bangla: this is what the buyer reads. */}
              <p lang="bn">{message}</p>
              <Button variant="outline" className="h-11 gap-2" onClick={copy}>
                <CopyIcon aria-hidden />
                {t("order.copy")}
              </Button>
            </div>
          )}
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run("advance", { payment_id: paymentId.trim() })) setOpen(false);
            }}
          >
            <Label htmlFor="payment">{t("order.paymentId")}</Label>
            <Input id="payment" required maxLength={100} className="num h-11" value={paymentId} onChange={(e) => setPaymentId(e.target.value)} />
            <Button type="submit" className="h-11 gap-2 text-base" loading={busy === key("advance")} disabled={busy !== null || !paymentId.trim()}>
              <PackageCheckIcon aria-hidden />
              {t("order.savePayment")}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Outcome({ busy, run }: PanelProps) {
  const { t } = useT();
  return (
    <section className="flex flex-col gap-3">
      <Heading title={t("order.shippedTitle")} text={t("order.shippedText")} />
      <div className="grid grid-cols-2 gap-3">
        {(["delivered", "returned"] as const).map((outcome) => (
          <Confirm
            key={outcome}
            trigger={
              <Button variant="outline" className="h-11 gap-2 text-base" disabled={busy !== null}>
                {outcome === "delivered" ? <PackageCheckIcon aria-hidden /> : <Undo2Icon aria-hidden />}
                {t(`order.${outcome}`)}
              </Button>
            }
            title={t(`order.${outcome}`)}
            text={t("order.outcomeAsk", { status: t(`status.${outcome}`) })}
            confirm={t("common.confirm")}
            loading={busy === key("outcome", outcome)}
            onConfirm={() => run("outcome", { outcome })}
          />
        ))}
      </div>
    </section>
  );
}
