"use client";

import { useEffect, useRef, useState } from "react";
import { MessageCircleIcon, SendIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { get, send } from "@/lib/api";
import { useT } from "@/lib/i18n";
import type { Order } from "@/lib/types";
import { cn } from "@/lib/utils";

type Turn = { call_id: string; reply: string; done: boolean; outcome: string | null };
type Msg = { from: "agent" | "buyer"; text: string };

/** Text stand-in for the call: an OpenRouter agent confirms the order, the person at the keyboard plays the buyer. */
export function ChatButton({ order, onChange, disabled, className }: { order: Order; onChange: (order: Order) => void; disabled?: boolean; className?: string }) {
  const { t, errorText } = useT();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<string | null>(null);
  const callId = useRef<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs, busy]);

  async function turn(message: string) {
    setBusy(true);
    try {
      const r = await send<Turn>(`/api/orders/${order.id}/chat`, { call_id: callId.current, message });
      const first = !callId.current;
      callId.current = r.call_id;
      setMsgs((m) => [...m, { from: "agent", text: r.reply }]);
      if (r.done) setOutcome(r.outcome);
      if (r.done || first) {
        onChange(await get<Order>(`/api/orders/${order.id}`));
      }
    } catch (error) {
      toast.error(errorText(error));
      if (!callId.current) setOpen(false); // the chat never started
    } finally {
      setBusy(false);
    }
  }

  function start() {
    callId.current = null;
    setMsgs([]);
    setOutcome(null);
    setText("");
    setOpen(true);
    turn("");
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const message = text.trim();
    if (!message || busy || outcome) return;
    setMsgs((m) => [...m, { from: "buyer", text: message }]);
    setText("");
    turn(message);
  }

  return (
    <>
      <Button variant="outline" className={cn("h-11 gap-2 text-base", className)} disabled={disabled} onClick={start}>
        <MessageCircleIcon aria-hidden />
        {t("chat.start")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent showCloseButton={false} className="w-[340px] max-w-[calc(100%-2rem)] gap-0 overflow-hidden rounded-[2.5rem] border-[10px] border-neutral-900 bg-background p-0 sm:max-w-[340px]">
          <span aria-hidden className="mx-auto mt-2 block h-5 w-24 rounded-full bg-neutral-900" />
          <DialogHeader className="gap-0.5 border-b px-4 pb-3 pt-2 text-left">
            <DialogTitle className="flex items-center gap-2 text-base">
              {t("chat.title")}
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-800">{t("chat.demo")}</span>
            </DialogTitle>
            <DialogDescription className="text-xs">{t("chat.text")}</DialogDescription>
          </DialogHeader>
          <div role="log" aria-live="polite" className="flex h-80 flex-col gap-2 overflow-y-auto bg-muted/60 p-3">
            {msgs.map((m, i) => (
              <p
                key={i}
                className={cn(
                  "max-w-[85%] rounded-2xl px-3 py-2 text-sm",
                  m.from === "agent" ? "self-start bg-card" : "self-end bg-primary text-primary-foreground",
                )}
              >
                {m.text}
              </p>
            ))}
            {busy && <p className="self-start text-sm text-muted-foreground">…</p>}
            <div ref={end} />
          </div>
          <div className="flex flex-col gap-2 p-3">
            {outcome ? (
              <>
                <p role="status" className="text-center text-sm font-semibold">
                  {t(`outcome.${outcome}` as never)}
                </p>
                <Button className="h-11" onClick={() => setOpen(false)}>
                  {t("call.close")}
                </Button>
              </>
            ) : (
              <form onSubmit={submit} className="flex gap-2">
                <Input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={t("chat.placeholder")} aria-label={t("chat.placeholder")} className="h-11" />
                <Button type="submit" className="h-11" disabled={busy || !text.trim()} aria-label={t("chat.send")}>
                  <SendIcon aria-hidden />
                </Button>
              </form>
            )}
            <span aria-hidden className="mx-auto mt-1 block h-1 w-24 rounded-full bg-neutral-900/80" />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
