"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import useSWR, { useSWRConfig } from "swr";
import { LoadError } from "@/components/load-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { get, send } from "@/lib/api";
import { percent, taka } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { Action, Me, Summary } from "@/lib/types";

const ACTIONS: Action[] = ["ship", "call", "advance"];

export default function DashboardPage() {
  const { t, errorText } = useT();
  const { mutate: mutateAll } = useSWRConfig();
  const { data: me } = useSWR<Me>("/api/auth/me", get);
  const { data, error, mutate } = useSWR<Summary>("/api/reports/summary", get);
  const { data: review } = useSWR<{ count: number }>("/api/orders?review=1", get);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function simulate() {
    setBusy(true);
    try {
      const { updated } = await send<{ updated: number }>("/api/demo/simulate-outcomes");
      toast.success(t("dash.simulated", { n: updated }));
      setConfirming(false);
      mutate();
      mutateAll((key) => typeof key === "string" && key.startsWith("/api/orders"));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  const maxAction = data ? Math.max(1, ...ACTIONS.map((a) => data.actions[a])) : 1;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t("dash.title")}</h1>
        {me?.demo_mode && (
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-muted px-2 py-1 text-sm">{t("dash.sample")}</span>
            <Button variant="outline" className="h-11" onClick={() => setConfirming(true)}>
              {t("dash.simulate")}
            </Button>
          </div>
        )}
      </div>

      {error && !data && <LoadError error={error} onRetry={() => mutate()} />}
      {!data && !error && <Skeleton className="h-64" />}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label={t("dash.orders")} value={String(data.orders)} />
            <Stat label={t("dash.returns")} value={String(data.returned)} />
            <Stat label={t("dash.rate")} value={percent(data.return_rate)} />
            <Stat label={t("dash.saved")} value={taka(data.est_saved)} />
          </div>
          <p className="-mt-3 text-sm text-muted-foreground">
            {t(data.est_saved_method === "control" ? "dash.savedControl" : "dash.savedExpected")}
          </p>

          {review && review.count > 0 && (
            <Link href="/orders?review=1" className="rounded-lg border p-4 font-medium hover:bg-muted/60">
              {t("dash.review")}: {review.count} →
            </Link>
          )}

          <div className="grid gap-6 md:grid-cols-2">
            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">{t("dash.compare")}</h2>
              <Bar label={t("dash.withGuard")} value={data.return_rate} text={percent(data.return_rate)} max={1} />
              {/* The API switches to "control" once both groups have 5 results. Fewer say nothing reliable. */}
              {data.control_return_rate === null || data.est_saved_method !== "control" ? (
                <p className="text-muted-foreground">{t("dash.noControl")}</p>
              ) : (
                <Bar
                  label={t("dash.control")}
                  value={data.control_return_rate}
                  text={percent(data.control_return_rate)}
                  max={1}
                />
              )}
            </section>

            <section className="flex flex-col gap-3">
              <h2 className="text-lg font-semibold">{t("dash.actions")}</h2>
              {ACTIONS.map((a) => (
                <Bar key={a} label={t(`option.${a}`)} value={data.actions[a]} text={String(data.actions[a])} max={maxAction} />
              ))}
              <p className="text-sm text-muted-foreground">{t("dash.overrides", { n: data.overrides })}</p>
            </section>
          </div>

          {data.advance_by_district.length > 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="text-lg font-semibold">{t("dash.districts")}</h2>
              <ul className="divide-y rounded-lg border">
                {data.advance_by_district.map((d) => (
                  <li key={d.district} className="flex justify-between px-4 py-2">
                    <span>{d.district}</span>
                    <span className="tabular-nums">{t("dash.districtRow", { asked: d.asked, total: d.total })}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogTitle>{t("dash.simulate")}</DialogTitle>
          <DialogDescription>{t("dash.simulateAsk")}</DialogDescription>
          <DialogFooter>
            <Button variant="ghost" className="h-11" onClick={() => setConfirming(false)}>
              {t("common.cancel")}
            </Button>
            <Button className="h-11" disabled={busy} onClick={simulate}>
              {t("dash.simulate")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className="text-2xl font-bold tabular-nums">{value}</span>
      </CardContent>
    </Card>
  );
}

function Bar({ label, value, text, max }: { label: string; value: number; text: string; max: number }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr_3rem] items-center gap-3">
      <span className="text-sm">{label}</span>
      <span className="h-4 rounded bg-muted">
        <span className="block h-full rounded bg-primary" style={{ width: `${(value / max) * 100}%` }} />
      </span>
      <span className="text-right tabular-nums">{text}</span>
    </div>
  );
}
