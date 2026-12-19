"use client";

import { useState } from "react";
import { toast } from "sonner";
import useSWR, { useSWRConfig } from "swr";
import { LoadError } from "@/components/load-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { get, send } from "@/lib/api";
import { percent } from "@/lib/format";
import { useT, type MessageKey } from "@/lib/i18n";
import type { FullSettings } from "@/lib/types";

type Form = Record<string, string>;
const MONEY = [
  ["default_margin", "settings.margin"],
  ["return_cost", "settings.returnCost"],
  ["call_cost", "settings.callCost"],
  ["advance_amount", "settings.advance"],
] as const;
// [field, label, learned key]
const CHANCES = [
  ["p_confirm_default", "settings.pConfirm", "a"],
  ["p_return_after_call", "settings.pReturnCall", "p_c"],
  ["p_pay_advance_default", "settings.pPay", "b"],
  ["p_return_after_adv", "settings.pReturnAdv", "p_a"],
] as const;

export default function SettingsPage() {
  const { t } = useT();
  const { data, error, mutate } = useSWR<FullSettings>("/api/seller/settings", get);
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <h1 className="text-2xl font-semibold">{t("settings.title")}</h1>
      {error && !data && <LoadError error={error} onRetry={() => mutate()} />}
      {!data && !error && <Skeleton className="h-96" />}
      {data && <SettingsForm data={data} onSaved={(next) => mutate(next, { revalidate: false })} />}
    </div>
  );
}

function SettingsForm({ data, onSaved }: { data: FullSettings; onSaved: (s: FullSettings) => void }) {
  const { t, errorText } = useT();
  const [form, setForm] = useState<Form>(() =>
    Object.fromEntries(
      ["shop_name", ...MONEY.map((m) => m[0]), ...CHANCES.map((c) => c[0]), "uncertain_band", "control_share"].map(
        (k) => [k, String(data[k as keyof FullSettings])],
      ),
    ),
  );
  const { mutate } = useSWRConfig();
  const [busy, setBusy] = useState(false);
  const webhook = `${window.location.origin}/api/hooks/orders/${data.webhook_token}`;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      onSaved(await send<FullSettings>("/api/seller/settings", form, "PATCH"));
      mutate("/api/auth/me"); // the header shows the shop name
      toast.success(t("common.saved"));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const field = (name: string, label: MessageKey, hint?: string, type = "number", max?: number) => (
    <div className="flex flex-col gap-1.5" key={name}>
      <Label htmlFor={name}>{t(label)}</Label>
      <Input
        id={name}
        type={type}
        step="any"
        max={max}
        maxLength={type === "text" ? 120 : undefined}
        min={type === "number" ? 0 : undefined}
        required
        className="h-11"
        value={form[name]}
        onChange={(e) => setForm({ ...form, [name]: e.target.value })}
      />
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </div>
  );

  function learned(key: "a" | "p_c" | "b" | "p_a") {
    const rate = data.learned[key];
    const n = data.learned.n[key];
    // Below min_n orders the backend still uses the default, so do not call the rate learned.
    return rate === null || n < data.learned.min_n
      ? t("settings.notEnough", { n, min: data.learned.min_n })
      : t("settings.learned", { rate: percent(rate), n });
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(webhook);
      toast.success(t("common.copied"));
    } catch {
      toast.error(t("common.copyFailed"));
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-5">
      {field("shop_name", "settings.shop", undefined, "text")}
      <h2 className="text-lg font-semibold">{t("settings.costs")}</h2>
      {MONEY.map(([name, label]) => field(name, label))}
      <h2 className="text-lg font-semibold">{t("settings.chances")}</h2>
      {CHANCES.map(([name, label, key]) => field(name, label, learned(key), "number", 1))}
      {field("uncertain_band", "settings.band", t("settings.bandHint"))}
      {field("control_share", "settings.control", undefined, "number", 1)}
      <Button type="submit" className="h-11 text-base" disabled={busy}>
        {t("common.save")}
      </Button>

      <section className="flex flex-col gap-2 border-t pt-5">
        <Label htmlFor="webhook">{t("settings.webhook")}</Label>
        <div className="flex gap-2">
          <Input id="webhook" readOnly className="h-11" value={webhook} />
          <Button type="button" variant="outline" className="h-11" onClick={copy}>
            {t("common.copy")}
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">{t("settings.webhookHint")}</p>
      </section>
    </form>
  );
}
