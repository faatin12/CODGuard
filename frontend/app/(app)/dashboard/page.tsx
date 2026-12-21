"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  PackageIcon,
  PiggyBankIcon,
  RotateCcwIcon,
  Undo2Icon,
} from "lucide-react";
import { toast } from "sonner";
import useSWR, { useSWRConfig } from "swr";
import { LoadError } from "@/components/load-error";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { get, send } from "@/lib/api";
import { percent, taka } from "@/lib/format";
import { useT } from "@/lib/i18n";
import type { Action, Me, Summary } from "@/lib/types";
import { cn } from "@/lib/utils";

const ACTIONS: Action[] = ["ship", "call", "advance"];
const ACTION_COLOR: Record<Action, string> = {
  ship: "bg-chart-1",
  call: "bg-chart-2",
  advance: "bg-chart-3",
};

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
    <div className="flex flex-col gap-8 animate-in fade-in-0 slide-in-from-bottom-2 duration-500">
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-3">
            {t("dash.title")}
            {me?.demo_mode && <Badge variant="secondary">{t("dash.sample")}</Badge>}
          </span>
        }
        description={t("dash.subtitle")}
        actions={
          me?.demo_mode && (
            <Button variant="outline" className="h-11" onClick={() => setConfirming(true)}>
              {t("dash.simulate")}
            </Button>
          )
        }
      />

      {error && !data && <LoadError error={error} onRetry={() => mutate()} />}
      {!data && !error && <DashSkeleton />}

      {data && (
        <>
          {/* 1. What needs the seller now. */}
          {review && review.count > 0 && (
            <Link
              href="/orders?review=1"
              className="flex min-h-12 items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-warning/20 via-warning/10 to-card px-5 py-3 font-medium shadow-sm ring-1 ring-warning/40 transition-all hover:-translate-y-0.5 hover:shadow-md"
            >
              <span>
                {t("dash.review")}: <span className="num font-semibold">{review.count}</span>
              </span>
              <ArrowRightIcon aria-hidden className="size-4" />
            </Link>
          )}

          {/* 2. The headline result, then the numbers that explain it. */}
          <div className="grid grid-cols-2 gap-5 lg:grid-cols-5">
            <Stat
              hero
              icon={PiggyBankIcon}
              label={t("dash.saved")}
              value={taka(data.est_saved)}
              sub={t(data.est_saved_method === "control" ? "dash.savedControl" : "dash.savedExpected")}
            />
            <Stat icon={PackageIcon} label={t("dash.orders")} value={String(data.orders)} sub={t("dash.delivered", { n: data.delivered })} />
            <Stat icon={Undo2Icon} label={t("dash.returns")} value={String(data.returned)} />
            <Stat icon={RotateCcwIcon} label={t("dash.rate")} value={percent(data.return_rate)} />
          </div>

          {/* 3. The proof, then 4. how the decisions were spread, then 5. the detail. */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
              <CardHeader>
                <CardTitle className="text-base">{t("dash.compare")}</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3">
                <Compare label={t("dash.withGuard")} value={data.return_rate} tone="good" />
                {/* The API switches to "control" once both groups have 5 results. Fewer say nothing reliable. */}
                {data.control_return_rate === null || data.est_saved_method !== "control" ? (
                  <p className="grid place-items-center rounded-xl border border-dashed bg-muted/30 p-4 text-center text-sm text-muted-foreground">{t("dash.noControl")}</p>
                ) : (
                  <Compare label={t("dash.control")} value={data.control_return_rate} tone="neutral" />
                )}
              </CardContent>
            </Card>

            <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
              <CardHeader>
                <CardTitle className="text-base">{t("dash.actions")}</CardTitle>
                <CardDescription>
                  {data.overrides > 0 ? (
                    <Link href="/orders?overridden=1" className="underline underline-offset-4 hover:text-foreground">
                      {t("dash.overrides", { n: data.overrides })}
                    </Link>
                  ) : (
                    t("dash.overrides", { n: data.overrides })
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {ACTIONS.map((a) => (
                  <Bar key={a} label={t(`option.${a}`)} value={data.actions[a]} max={maxAction} color={ACTION_COLOR[a]} />
                ))}
              </CardContent>
            </Card>
          </div>

          {data.advance_by_district.length > 0 && (
            <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
              <CardHeader>
                <CardTitle className="text-base">{t("dash.districts")}</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="divide-y">
                  {data.advance_by_district.map((d) => (
                    <li key={d.district} className="flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors first:pt-2.5 hover:bg-muted/50">
                      <span>{d.district}</span>
                      <span className="num text-sm text-muted-foreground">{t("dash.districtRow", { asked: d.asked, total: d.total })}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </>
      )}

      <Dialog open={confirming} onOpenChange={(o) => !busy && setConfirming(o)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dash.simulate")}</DialogTitle>
            <DialogDescription>{t("dash.simulateAsk")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" className="h-11" disabled={busy} onClick={() => setConfirming(false)}>
              {t("common.cancel")}
            </Button>
            <Button className="h-11" loading={busy} onClick={simulate}>
              {t("dash.simulate")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DashSkeleton() {
  const { t } = useT();
  return (
    <div className="flex flex-col gap-4" role="status" aria-label={t("common.loading")}>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-36 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-60 rounded-2xl" />
        <Skeleton className="h-60 rounded-2xl" />
      </div>
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  sub,
  hero = false,
}: {
  icon: typeof PackageIcon;
  label: string;
  value: string;
  sub?: string;
  hero?: boolean;
}) {
  return (
    <Card
      className={cn(
        "group relative overflow-hidden rounded-2xl shadow-sm ring-1 transition-all hover:-translate-y-0.5 hover:shadow-md",
        hero
          ? "col-span-2 bg-gradient-to-br from-primary/20 via-primary/5 to-card ring-primary/30"
          : "bg-gradient-to-br from-primary/10 via-card to-card ring-border/60 hover:ring-primary/30",
      )}
    >
      {hero && <div aria-hidden className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-primary/20 blur-3xl" />}
      <CardContent className="relative flex flex-col gap-3">
        <span className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium tracking-wider text-muted-foreground uppercase">{label}</span>
          <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary ring-1 ring-primary/20 transition-transform group-hover:scale-110">
            <Icon aria-hidden className="size-4" />
          </span>
        </span>
        <span className={cn("num font-semibold tracking-tight", hero ? "text-5xl text-primary" : "text-3xl")}>{value}</span>
        {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
      </CardContent>
    </Card>
  );
}

function Compare({ label, value, tone }: { label: string; value: number; tone: "good" | "neutral" }) {
  return (
    <div className={cn("flex flex-col gap-3 rounded-xl p-4", tone === "good" ? "bg-primary/5 ring-1 ring-primary/40" : "bg-muted/30 ring-1 ring-border")}>
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className={cn("num text-3xl font-semibold", tone === "good" && "text-primary")}>{percent(value)}</span>
      <span className="h-2.5 overflow-hidden rounded-full bg-muted">
        <span className={cn("block h-full rounded-full", tone === "good" ? "bg-primary" : "bg-muted-foreground/50")} style={{ width: `${Math.min(100, value * 100)}%` }} />
      </span>
    </div>
  );
}

function Bar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  return (
    <div className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-3">
      <span className="truncate text-sm">{label}</span>
      <span className="h-3.5 overflow-hidden rounded-full bg-muted/70">
        <span className={cn("block h-full rounded-full shadow-sm transition-[width] duration-700 motion-reduce:transition-none", color)} style={{ width: `${(value / max) * 100}%` }} />
      </span>
      <span className="num text-right font-semibold">{value}</span>
    </div>
  );
}
