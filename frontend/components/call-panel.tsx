"use client";

import { useEffect, useRef, useState } from "react";
import {
  AudioLinesIcon,
  CheckCircle2Icon,
  CheckIcon,
  LoaderIcon,
  MicIcon,
  PhoneCallIcon,
  PhoneIcon,
  PhoneOffIcon,
  SearchCheckIcon,
  XCircleIcon,
} from "lucide-react";
import { RetellWebClient } from "retell-client-js-sdk";
import { toast } from "sonner";
import useSWR from "swr";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ChatButton } from "@/components/chat-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ApiError, get, send } from "@/lib/api";
import { countCall } from "@/lib/mock-calls";
import { useT, type MessageKey } from "@/lib/i18n";
import type { Me, Order } from "@/lib/types";
import { cn } from "@/lib/utils";

type Phase = "idle" | "connecting" | "talking" | "waiting" | "late" | "done" | "failed";

const STEPS: { phases: Phase[]; label: MessageKey; icon: typeof PhoneIcon }[] = [
  { phases: ["connecting"], label: "call.step.dialing", icon: PhoneCallIcon },
  { phases: ["talking"], label: "call.step.inCall", icon: MicIcon },
  { phases: ["waiting", "late"], label: "call.step.analyzing", icon: SearchCheckIcon },
  { phases: ["done"], label: "call.step.done", icon: CheckIcon },
];

/** Starts a Retell call and, once it ends, waits for the result that arrives through the webhook. */
export function CallPanel({
  order,
  onChange,
  children,
}: {
  order: Order;
  onChange: (order: Order) => void;
  /** The manual decision buttons. Shown whenever no call is running here, so a lost call never blocks the order. */
  children: React.ReactNode;
}) {
  const { t, errorText } = useT();
  const { data: me } = useSWR<Me>("/api/auth/me", get);
  const [phase, setPhase] = useState<Phase>("idle");
  const [hidden, setHidden] = useState(false);
  const [speaker, setSpeaker] = useState<"agent" | "user" | null>(null);
  const [lastMode, setLastMode] = useState<"web" | "phone">("web");
  const [unavailable, setUnavailable] = useState(false);
  const client = useRef<RetellWebClient | null>(null);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);

  function endCall() {
    const web = client.current;
    client.current = null; // first, so the events this triggers are ignored
    web?.stopCall();
  }

  useEffect(
    () => () => {
      clearInterval(timer.current);
      endCall();
      setPhase("idle"); // Next.js can bring this page back later with its state
    },
    [],
  );

  // Poll up to 30 s for the outcome (2 s apart).
  function waitForOutcome() {
    setPhase("waiting");
    let tries = 0;
    timer.current = setInterval(async () => {
      tries += 1;
      try {
        const latest = await get<Order>(`/api/orders/${order.id}`);
        onChange(latest);
        if (latest.latest_call?.outcome || tries >= 15) {
          clearInterval(timer.current);
          if (latest.latest_call?.outcome) setHidden(false);
          setPhase(latest.latest_call?.outcome ? "done" : "late");
        }
      } catch {
        if (tries >= 15) {
          clearInterval(timer.current);
          setPhase("late");
        }
      }
    }, 2000);
  }

  async function start(mode: "web" | "phone") {
    setLastMode(mode);
    setHidden(false);
    setSpeaker(null);
    setPhase("connecting");
    try {
      const { access_token, call_id } = await send<{ access_token: string; call_id: string }>(`/api/orders/${order.id}/calls`, { mode });
      countCall(order.id);
      onChange(await get<Order>(`/api/orders/${order.id}`)); // now `calling`, which starts the page polling
      if (mode === "phone") return waitForOutcome();
      const web = new RetellWebClient();
      client.current = web;
      const current = () => client.current === web;
      web.on("call_started", () => current() && setPhase("talking"));
      web.on("call_ended", () => {
        if (!current()) return;
        setSpeaker(null);
        client.current = null;
        waitForOutcome();
      });
      web.on("agent_start_talking", () => setSpeaker("agent"));
      web.on("agent_stop_talking", () => setSpeaker(null));
      web.on("error", (e) => {
        console.error("Retell call error", e);
        if (!current()) return;
        endCall();
        toast.error(t("call.failed"));
        setPhase("failed");
      });
      await web.startCall({ accessToken: access_token, callId: call_id }); // SDK 3.x needs the call id too
    } catch (error) {
      console.error("Retell call failed to start", error);
      endCall();
      if (error instanceof ApiError && error.code === "calls_not_configured") {
        setUnavailable(true);
        setPhase("idle");
      } else {
        setPhase("failed");
      }
      // Anything that is not from our API is the call itself failing, such as a blocked microphone.
      toast.error(error instanceof ApiError ? errorText(error) : t("call.failed"));
    }
  }

  const live = phase === "connecting" || phase === "talking";
  const open = phase !== "idle" && !hidden;
  const current = STEPS.findIndex((s) => s.phases.includes(phase));
  const failed = phase === "failed" || phase === "late";

  function close() {
    if (live) return; // hang up first
    if (phase === "waiting") setHidden(true);
    else setPhase("idle");
  }

  // The call can fail or its result never arrive: the order then stays `calling` with nothing running here.
  const noResult = phase === "idle" && order.status === "calling";

  return (
    <>
    {(
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("call.title")}</CardTitle>
        <CardDescription>{t("order.callText")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {noResult && (
          <p role="status" className="rounded-lg bg-muted/60 p-3 text-sm">
            {t("call.noResult")}
          </p>
        )}
        {phase === "waiting" && hidden ? (
          <Button variant="outline" className="h-11 gap-2" onClick={() => setHidden(false)}>
            <LoaderIcon aria-hidden className="animate-spin motion-reduce:animate-none" />
            {t("call.waiting")}
          </Button>
        ) : (
          <>
            {!unavailable && (
              <Button className="h-11 gap-2 text-base" disabled={phase !== "idle"} onClick={() => start("web")}>
                <MicIcon aria-hidden />
                {t(order.latest_call ? "call.again" : "call.web")}
              </Button>
            )}
            <ChatButton order={order} onChange={onChange} disabled={phase !== "idle"} />
            {me?.phone_calls_enabled && (
              <Button variant="outline" className="h-11 gap-2 text-base" disabled={phase !== "idle"} onClick={() => start("phone")}>
                <PhoneIcon aria-hidden />
                {t("call.phone")}
              </Button>
            )}
          </>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={(o) => !o && close()}>
        <DialogContent className="sm:max-w-md" showCloseButton={!live}>
          <DialogHeader>
            <DialogTitle className="text-lg">{t("call.title")}</DialogTitle>
            <DialogDescription>{t("call.dialogText")}</DialogDescription>
          </DialogHeader>

          <ol className="flex items-start justify-between gap-1" aria-label={t("call.title")}>
            {STEPS.map((step, i) => {
              const done = current > i || phase === "done";
              const active = current === i && !failed;
              const bad = current === i && failed;
              const Icon = bad ? XCircleIcon : done ? CheckCircle2Icon : step.icon;
              return (
                <li key={step.label} className="flex flex-1 flex-col items-center gap-2 text-center" aria-current={active ? "step" : undefined}>
                  <span
                    className={cn(
                      "relative grid size-11 place-items-center rounded-full border-2 text-muted-foreground transition-colors",
                      done && "border-primary bg-primary text-primary-foreground",
                      active && "border-primary text-primary",
                      bad && "border-destructive bg-destructive/10 text-destructive",
                    )}
                  >
                    
                    <Icon aria-hidden className="relative size-5" />
                  </span>
                  <span className={cn("text-xs", active || done ? "font-semibold text-foreground" : "text-muted-foreground")}>{t(step.label)}</span>
                </li>
              );
            })}
          </ol>

          <div role="status" aria-live="polite" className="flex min-h-14 flex-col items-center justify-center gap-2 rounded-lg bg-muted/60 p-4 text-center">
            {phase === "connecting" && <p>{t("call.connecting")}</p>}
            {phase === "talking" && (
              <p className="flex items-center gap-2">
                <AudioLinesIcon aria-hidden className={"size-5 text-primary"} />
                {speaker === "agent" ? t("call.agentTalking") : t("call.talking")}
              </p>
            )}
            {phase === "waiting" && <p>{t("call.waiting")}</p>}
            {phase === "done" && (
              <p className="font-semibold">{order.latest_call?.outcome ? t(`outcome.${order.latest_call.outcome}`) : t("call.step.done")}</p>
            )}
          </div>

          {failed && (
            <Alert variant="destructive" className="border-destructive/30 bg-destructive/5">
              <XCircleIcon aria-hidden />
              <AlertDescription>{t(phase === "late" ? "call.late" : "call.failed")}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-2">
            {phase === "talking" && (
              <Button variant="destructive" className="h-11 gap-2" onClick={() => client.current?.stopCall()}>
                <PhoneOffIcon aria-hidden />
                {t("call.hangup")}
              </Button>
            )}
            {phase === "late" && (
              <Button className="h-11" onClick={waitForOutcome}>
                {t("call.checkAgain")}
              </Button>
            )}
            {phase === "failed" && (
              <Button className="h-11" onClick={() => start(lastMode)}>
                {t("call.retry")}
              </Button>
            )}
            {failed && (
              <Button variant="outline" className="h-11" onClick={() => setPhase("idle")}>
                {t("call.manual")}
              </Button>
            )}
            {phase === "done" && (
              <Button className="h-11" onClick={() => setPhase("idle")}>
                {t("call.close")}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
    )}
    {phase === "idle" && children}
    </>
  );
}
