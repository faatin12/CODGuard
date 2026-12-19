"use client";

import { useEffect, useRef, useState } from "react";
import { RetellWebClient } from "retell-client-js-sdk";
import { toast } from "sonner";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { ApiError, get, send } from "@/lib/api";
import { useT } from "@/lib/i18n";
import type { Me, Order } from "@/lib/types";

type Phase = "idle" | "connecting" | "talking" | "waiting";
const RESULT_TIMEOUT_MS = 30_000;

type Props = {
  order: Order;
  onChange: (order: Order) => void;
  /** The manual decision buttons. Shown whenever no call is running, so a lost call never blocks the order. */
  children: React.ReactNode;
};

/**
 * Starts a Retell call. The result arrives through the webhook; OrderView polls the order while its
 * status is `calling`, so this panel only tracks whether a call is running on this device.
 */
export function CallPanel({ order, onChange, children }: Props) {
  const { t, errorText } = useT();
  const { data: me } = useSWR<Me>("/api/auth/me", get);
  const [phase, setPhase] = useState<Phase>("idle");
  const [agentTalking, setAgentTalking] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const client = useRef<RetellWebClient | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function endCall() {
    const web = client.current;
    client.current = null; // first, so the events this triggers are ignored
    web?.stopCall();
  }

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      endCall();
      setPhase("idle"); // Next.js can bring this page back later with its state
    },
    [],
  );

  function waitForResult() {
    setPhase("waiting");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setPhase("idle"), RESULT_TIMEOUT_MS);
  }

  async function start(mode: "web" | "phone") {
    setPhase("connecting");
    setAgentTalking(false);
    try {
      const { access_token } = await send<{ access_token: string }>(`/api/orders/${order.id}/calls`, { mode });
      onChange(await get<Order>(`/api/orders/${order.id}`)); // now `calling`, which starts the polling
      if (mode === "phone") return waitForResult();
      const web = new RetellWebClient();
      client.current = web;
      const current = () => client.current === web;
      web.on("call_started", () => current() && setPhase("talking"));
      web.on("call_ended", () => {
        if (!current()) return;
        client.current = null;
        waitForResult();
      });
      web.on("agent_start_talking", () => setAgentTalking(true));
      web.on("agent_stop_talking", () => setAgentTalking(false));
      web.on("error", () => {
        if (!current()) return;
        endCall();
        toast.error(t("call.failed"));
        setPhase("idle");
      });
      await web.startCall({ accessToken: access_token });
    } catch (error) {
      endCall();
      const notConfigured = error instanceof ApiError && error.code === "calls_not_configured";
      if (notConfigured) setUnavailable(true);
      // Anything that is not from our API is the call itself failing, such as a blocked microphone.
      toast.error(error instanceof ApiError ? errorText(error) : t("call.failed"));
      setPhase("idle");
    }
  }

  // The result can land before the timeout: the order has then left `calling`.
  const shown = phase === "waiting" && order.status !== "calling" ? "idle" : phase;
  const noResult = shown === "idle" && order.status === "calling";

  return (
    <>
      {!(unavailable && shown === "idle") && (
        <section className="flex flex-col gap-3 rounded-lg border p-4">
          <h2 className="text-lg font-semibold">{t("call.title")}</h2>
          {noResult && <p role="status">{t("call.noResult")}</p>}
          {shown === "idle" ? (
            <div className="flex flex-col gap-2">
              <Button className="h-11 text-base" onClick={() => start("web")}>
                {t(order.latest_call ? "call.again" : "call.web")}
              </Button>
              {me?.phone_calls_enabled && (
                <Button variant="outline" className="h-11 text-base" onClick={() => start("phone")}>
                  {t("call.phone")}
                </Button>
              )}
            </div>
          ) : (
            <p role="status">
              {shown === "connecting" && t("call.connecting")}
              {shown === "talking" && t(agentTalking ? "call.agentTalking" : "call.talking")}
              {shown === "waiting" && t("call.waiting")}
            </p>
          )}
          {shown === "talking" && (
            <Button variant="outline" className="h-11" onClick={() => client.current?.stopCall()}>
              {t("call.hangup")}
            </Button>
          )}
        </section>
      )}
      {shown === "idle" && children}
    </>
  );
}
