"use client";

import { useEffect, useRef, useState } from "react";
import { RetellWebClient } from "retell-client-js-sdk";
import { toast } from "sonner";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { get, send } from "@/lib/api";
import { countCall } from "@/lib/mock-calls";
import { useT } from "@/lib/i18n";
import type { Me, Order } from "@/lib/types";

type Phase = "idle" | "connecting" | "talking" | "waiting" | "late";

/** Starts a Retell call and, once it ends, waits for the result that arrives through the webhook. */
export function CallPanel({ order, onChange }: { order: Order; onChange: (order: Order) => void }) {
  const { t, errorText } = useT();
  const { data: me } = useSWR<Me>("/api/auth/me", get);
  const [phase, setPhase] = useState<Phase>("idle");
  const [speaker, setSpeaker] = useState<"agent" | "user" | null>(null);
  const client = useRef<RetellWebClient | null>(null);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);

  useEffect(
    () => () => {
      clearInterval(timer.current);
      client.current?.stopCall();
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
          setPhase(latest.latest_call?.outcome ? "idle" : "late");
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
    setPhase("connecting");
    try {
      const { access_token } = await send<{ access_token: string }>(`/api/orders/${order.id}/calls`, { mode });
      countCall(order.id);
      if (mode === "phone") return waitForOutcome();
      const web = new RetellWebClient();
      client.current = web;
      web.on("call_started", () => setPhase("talking"));
      web.on("call_ended", () => {
        setSpeaker(null);
        client.current = null;
        waitForOutcome();
      });
      web.on("agent_start_talking", () => setSpeaker("agent"));
      web.on("agent_stop_talking", () => setSpeaker(null));
      web.on("error", () => {
        toast.error(t("call.failed"));
        web.stopCall();
        setPhase("idle");
      });
      await web.startCall({ accessToken: access_token });
    } catch (error) {
      toast.error(errorText(error));
      setPhase("idle");
    }
  }

  
  return (
    <section className="flex flex-col gap-3 rounded-lg border p-4">
      <h2 className="text-lg font-semibold">{t("call.title")}</h2>
      {phase === "idle" && (
        <div className="flex flex-col gap-2">
          <Button className="h-11 text-base" onClick={() => start("web")}>
            {t("call.web")}
          </Button>
          {me?.phone_calls_enabled && (
            <Button variant="outline" className="h-11 text-base" onClick={() => start("phone")}>
              {t("call.phone")}
            </Button>
          )}
        </div>
      )}
      {(phase === "connecting" || phase === "talking" || phase === "waiting") && (
        <p role="status">
          {phase === "connecting" && t("call.connecting")}
          {phase === "talking" && (speaker === "agent" ? t("call.agentTalking") : t("call.talking"))}
          {phase === "waiting" && t("call.waiting")}
        </p>
      )}
      {phase === "late" && (
        <div className="flex flex-col gap-2">
          <p role="alert">{t("call.late")}</p>
          <Button className="h-11" onClick={waitForOutcome}>
            {t("call.checkAgain")}
          </Button>
          <Button variant="outline" className="h-11" onClick={() => setPhase("idle")}>
            {t("call.manual")}
          </Button>
        </div>
      )}
      {phase === "talking" && (
        <Button variant="outline" className="h-11" onClick={() => client.current?.stopCall()}>
          {t("call.hangup")}
        </Button>
      )}
    </section>
  );
}
