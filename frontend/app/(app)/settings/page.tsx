"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon, SaveIcon } from "lucide-react";
import { toast } from "sonner";
import useSWR, { useSWRConfig } from "swr";
import { LoadError } from "@/components/load-error";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <PageHeader title={t("settings.title")} description={t("settings.subtitle")} />
      {error && !data && <LoadError error={error} onRetry={() => mutate()} />}
      {!data && !error && (
        <div className="flex flex-col gap-6" role="status" aria-label={t("common.loading")}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-56 rounded-lg" />
          ))}
        </div>
      )}
      {data && <SettingsForm data={data} onSaved={(next) => mutate(next, { revalidate: false })} />}
    </div>
  );
}

function Section({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-8">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {text && <p className="mt-1 text-sm text-muted-foreground">{text}</p>}
      </div>
      <Card>
        <CardContent className="grid gap-5 sm:grid-cols-2">{children}</CardContent>
      </Card>
    </section>
  );
}

function SettingsForm({ data, onSaved }: { data: FullSettings; onSaved: (s: FullSettings) => void }) {
  const { t, errorText } = useT();
  const { mutate } = useSWRConfig();
  const initial: Form = Object.fromEntries(
    ["shop_name", ...MONEY.map((m) => m[0]), ...CHANCES.map((c) => c[0]), "uncertain_band", "control_share"].map((k) => [k, String(data[k as keyof FullSettings])]),
  );
  const [form, setForm] = useState<Form>(initial);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const webhook = `${window.location.origin}/api/hooks/orders/${data.webhook_token}`;
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      onSaved(await send<FullSettings>("/api/seller/settings", form, "PATCH"));
      mutate("/api/auth/me"); // the sidebar shows the shop name
      toast.success(t("common.saved"));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const field = (name: string, label: MessageKey, hint?: React.ReactNode, type = "number", wide = false, max?: number) => (
    <div className={`flex flex-col gap-1.5 ${wide ? "sm:col-span-2" : ""}`} key={name}>
      <Label htmlFor={name}>{t(label)}</Label>
      <Input
        id={name}
        type={type}
        step="any"
        max={max}
        maxLength={type === "text" ? 120 : undefined}
        min={type === "number" ? 0 : undefined}
        required
        className={`h-11 ${type === "number" ? "num" : ""}`}
        value={form[name]}
        onChange={(e) => setForm({ ...form, [name]: e.target.value })}
      />
      {hint && <div className="text-sm text-muted-foreground">{hint}</div>}
    </div>
  );

  function learned(key: "a" | "p_c" | "b" | "p_a") {
    const rate = data.learned[key];
    const n = data.learned.n[key];
    return (
      <span>{rate === null || n < data.learned.min_n ? t("settings.notEnough", { n, min: data.learned.min_n }) : t("settings.learned", { rate: percent(rate), n })}</span>
    );
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(webhook);
      toast.success(t("common.copied"));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t("common.copyFailed"));
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-8">
      <Section title={t("settings.shopTitle")} text={t("settings.shopText")}>
        {field("shop_name", "settings.shop", undefined, "text", true)}
      </Section>
      <Section title={t("settings.costs")} text={t("settings.costsText")}>
        {MONEY.map(([name, label]) => field(name, label))}
      </Section>
      <Section title={t("settings.chances")} text={t("settings.chancesText")}>
        {CHANCES.map(([name, label, key]) => field(name, label, learned(key), "number", false, 1))}
      </Section>
      <Section title={t("settings.bandTitle")} text={t("settings.bandText")}>
        {field("uncertain_band", "settings.band", t("settings.bandHint"))}
        {field("control_share", "settings.control", undefined, "number", false, 1)}
      </Section>

      <section className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-8">
        <div>
          <h2 className="text-base font-semibold">{t("settings.webhook")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("settings.webhookHint")}</p>
        </div>
        <Card>
          <CardContent className="flex gap-2">
            <Input id="webhook" aria-label={t("settings.webhook")} readOnly className="num h-11" value={webhook} />
            <Button type="button" variant="outline" className="h-11 min-w-28 gap-2" onClick={copy}>
              {copied ? <CheckIcon aria-hidden className="text-primary" /> : <CopyIcon aria-hidden />}
              {copied ? t("common.copied") : t("common.copy")}
            </Button>
          </CardContent>
        </Card>
      </section>

      <div className="sticky bottom-0 z-30 -mx-4 border-t bg-background sm:-mx-6">
        <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <span className="text-sm text-muted-foreground" role="status">
            {dirty ? t("settings.unsaved") : t("settings.upToDate")}
          </span>
          <Button type="submit" className="h-11 gap-2 px-6 text-base" loading={busy} disabled={!dirty}>
            {!busy && <SaveIcon aria-hidden />}
            {t("common.save")}
          </Button>
        </div>
      </div>
    </form>
  );
}
