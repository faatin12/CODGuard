"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import {
  CheckIcon,
  CopyIcon,
  LogOutIcon,
  PlugZapIcon,
  PercentIcon,
  SaveIcon,
  SlidersHorizontalIcon,
  StoreIcon,
  UserCircleIcon,
  WalletIcon,
  type LucideIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import useSWR, { useSWRConfig } from "swr";
import { useLogout } from "@/components/app-sidebar";
import { LoadError } from "@/components/load-error";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { get, send } from "@/lib/api";
import { percent } from "@/lib/format";
import { useT, type MessageKey } from "@/lib/i18n";
import type { FullSettings, Me } from "@/lib/types";
import { cn } from "@/lib/utils";

type Form = Record<string, string>;
type Learned = "a" | "p_c" | "b" | "p_a";

const MONEY = [
  ["default_margin", "settings.margin", "settings.marginHint"],
  ["return_cost", "settings.returnCost", "settings.returnCostHint"],
  ["call_cost", "settings.callCost", "settings.callCostHint"],
  ["advance_amount", "settings.advance", "settings.advanceHint"],
] as const;
// [field, label, learned key]
const CHANCES: readonly (readonly [string, MessageKey, Learned])[] = [
  ["p_confirm_default", "settings.pConfirm", "a"],
  ["p_return_after_call", "settings.pReturnCall", "p_c"],
  ["p_pay_advance_default", "settings.pPay", "b"],
  ["p_return_after_adv", "settings.pReturnAdv", "p_a"],
];

// Each section owns its fields, so the nav can show where unsaved changes are.
function subscribeHash(notify: () => void) {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
}

function readHashSection() {
  const id = window.location.hash.slice(1);
  return SECTIONS.some((s) => s.id === id) ? id : "shop";
}

const SECTIONS: { id: string; label: MessageKey; icon: LucideIcon; fields: string[] }[] = [
  { id: "shop", label: "settings.nav.shop", icon: StoreIcon, fields: ["shop_name"] },
  { id: "costs", label: "settings.nav.costs", icon: WalletIcon, fields: MONEY.map((m) => m[0]) },
  { id: "model", label: "settings.nav.model", icon: PercentIcon, fields: CHANCES.map((c) => c[0]) },
  { id: "rules", label: "settings.nav.rules", icon: SlidersHorizontalIcon, fields: ["uncertain_band", "control_share"] },
  { id: "integrations", label: "settings.nav.integrations", icon: PlugZapIcon, fields: [] },
  { id: "account", label: "settings.nav.account", icon: UserCircleIcon, fields: [] },
];

const EXAMPLE_BODY = `{
  "name": "Rahim Uddin",
  "phone": "01712345678",
  "address": "House 12, Road 4, Mirpur, Dhaka",
  "product": "Cotton panjabi",
  "price": 1200,
  "profit": 300
}`;

export default function SettingsPage() {
  const { t } = useT();
  const { data, error, mutate } = useSWR<FullSettings>("/api/seller/settings", get);
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8 animate-in fade-in-0 slide-in-from-bottom-2 duration-500">
      <PageHeader title={t("settings.title")} description={t("settings.subtitle")} />
      {error && !data && <LoadError error={error} onRetry={() => mutate()} />}
      {!data && !error && (
        <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]" role="status" aria-label={t("common.loading")}>
          <Skeleton className="h-11 lg:h-72" />
          <div className="flex flex-col gap-4">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-64" />
          </div>
        </div>
      )}
      {data && <SettingsForm data={data} onSaved={(next) => mutate(next, { revalidate: false })} />}
    </div>
  );
}

function SettingsForm({ data, onSaved }: { data: FullSettings; onSaved: (s: FullSettings) => void }) {
  const { t, errorText } = useT();
  const { mutate } = useSWRConfig();
  const formRef = useRef<HTMLFormElement>(null);
  const initial: Form = Object.fromEntries(
    SECTIONS.flatMap((s) => s.fields).map((k) => [k, String(data[k as keyof FullSettings])]),
  );
  const [form, setForm] = useState<Form>(initial);
  const [busy, setBusy] = useState(false);
  // The hash is read through useSyncExternalStore: the server value is "shop", so the first
  // client render matches the server HTML, then switches to the section in the URL.
  const hashSection = useSyncExternalStore(subscribeHash, readHashSection, () => "shop");
  const [picked, setSectionState] = useState<string | null>(null);
  const section = picked ?? hashSection;
  const dirtyFields = Object.keys(form).filter((k) => form[k] !== initial[k]);
  const dirty = dirtyFields.length > 0;

  function setSection(id: string) {
    setSectionState(id);
    window.history.replaceState(null, "", `#${id}`); // a link to a section opens on it
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    // Sections are all mounted but one is hidden, and the browser cannot show a bubble on a hidden input:
    // find the first bad value, open its section, then show the message.
    const bad = formRef.current?.querySelector<HTMLInputElement>(":invalid");
    if (bad) {
      const id = bad.closest<HTMLElement>("[data-section]")?.dataset.section;
      if (id) setSection(id);
      requestAnimationFrame(() => bad.reportValidity());
      return;
    }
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

  const input = (name: string, label: MessageKey, opts: { hint?: React.ReactNode; type?: string; max?: number; prefix?: string } = {}) => {
    const { hint, type = "number", max, prefix } = opts;
    return (
      <div className="flex flex-col gap-1.5" key={name}>
        <Label htmlFor={name}>{t(label)}</Label>
        <div className="relative">
          {prefix && (
            <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-muted-foreground">
              {prefix}
            </span>
          )}
          <Input
            id={name}
            type={type}
            step="any"
            max={max}
            maxLength={type === "text" ? 120 : undefined}
            min={type === "number" ? 0 : undefined}
            required
            className={cn("h-11", type === "number" && "num", prefix && "pl-8")}
            value={form[name]}
            onChange={(e) => setForm({ ...form, [name]: e.target.value })}
          />
        </div>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </div>
    );
  };

  const controlShare = Number(form.control_share);

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10">
        <nav aria-label={t("settings.nav.label")} className="-mx-4 overflow-x-auto px-4 lg:sticky lg:top-20 lg:mx-0 lg:self-start lg:overflow-visible lg:px-0">
          <ul className="flex gap-1 lg:flex-col">
            {SECTIONS.map(({ id, label, icon: Icon, fields }) => {
              const active = id === section;
              const changed = fields.some((f) => dirtyFields.includes(f));
              return (
                <li key={id} className="shrink-0">
                  <button
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => setSection(id)}
                    className={cn(
                      "flex h-11 w-full items-center gap-2.5 rounded-xl px-3.5 text-sm whitespace-nowrap text-muted-foreground transition-all hover:bg-muted/70 hover:text-foreground",
                      active && "bg-gradient-to-r from-primary/15 to-primary/5 font-medium text-foreground shadow-sm ring-1 ring-primary/25",
                    )}
                  >
                    <Icon aria-hidden className={cn("size-4", active && "text-primary")} />
                    {t(label)}
                    {changed && (
                      <>
                        <span aria-hidden className="ml-auto size-1.5 rounded-full bg-primary" />
                        <span className="sr-only">{t("settings.sectionDirty")}</span>
                      </>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <form id="settings-form" ref={formRef} noValidate onSubmit={save} className="min-w-0">
          <Panel id="shop" active={section} title={t("settings.shopTitle")} text={t("settings.shopText")}>
            <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
              <CardContent className="flex flex-col gap-5">
                {input("shop_name", "settings.shop", { type: "text" })}
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="account-email">{t("settings.email")}</Label>
                  <AccountEmail />
                  <p className="text-sm text-muted-foreground">{t("settings.emailHint")}</p>
                </div>
              </CardContent>
            </Card>
          </Panel>

          <Panel id="costs" active={section} title={t("settings.costs")} text={t("settings.costsText")}>
            <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
              <CardContent className="grid gap-5 sm:grid-cols-2">
                {MONEY.map(([name, label, hint]) => input(name, label, { hint: t(hint), prefix: "৳" }))}
              </CardContent>
            </Card>
          </Panel>

          <Panel id="model" active={section} title={t("settings.chances")} text={t("settings.chancesText")}>
            <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
              <CardContent className="divide-y">
                {CHANCES.map(([name, label, key]) => {
                  const rate = data.learned[key];
                  const n = data.learned.n[key];
                  const min = data.learned.min_n;
                  const ready = rate !== null && n >= min;
                  return (
                    <div key={name} className="grid gap-3 py-5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_9rem] sm:gap-6">
                      <div className="flex min-w-0 flex-col gap-2">
                        <Label htmlFor={name}>{t(label)}</Label>
                        <Progress value={Math.min(100, (n / min) * 100)} aria-label={t("settings.learnedProgress", { n, min })} className="gap-0" />
                        <p className="text-sm text-muted-foreground">
                          {ready ? t("settings.usingLearned", { rate: percent(rate) }) : t("settings.usingDefault")}
                          {" · "}
                          <span className="num">{t("settings.learnedProgress", { n: Math.min(n, min), min })}</span>
                        </p>
                      </div>
                      <Input
                        id={name}
                        type="number"
                        step="any"
                        min={0}
                        max={1}
                        required
                        className="num h-11"
                        value={form[name]}
                        onChange={(e) => setForm({ ...form, [name]: e.target.value })}
                      />
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </Panel>

          <Panel id="rules" active={section} title={t("settings.bandTitle")} text={t("settings.bandText")}>
            <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
              <CardContent className="grid gap-5 sm:grid-cols-2">
                {input("uncertain_band", "settings.band", { hint: t("settings.bandHint"), prefix: "৳" })}
                {input("control_share", "settings.control", {
                  max: 1,
                  hint: Number.isFinite(controlShare) ? t("settings.controlPercent", { p: percent(controlShare) }) : undefined,
                })}
              </CardContent>
            </Card>
          </Panel>

          <Panel id="integrations" active={section} title={t("settings.integrationsTitle")} text={t("settings.integrationsText")}>
            <Integrations data={data} />
          </Panel>

          <Panel id="account" active={section} title={t("settings.accountTitle")} text={t("settings.accountText")}>
            <AccountPanel />
          </Panel>
        </form>
      </div>

      <div className="sticky bottom-0 z-30 -mx-4 border-t bg-background/80 shadow-[0_-8px_24px_-12px_rgb(0_0_0/0.15)] backdrop-blur-md sm:-mx-6">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <span className="text-sm text-muted-foreground" role="status">
            {dirty ? t("settings.unsaved") : t("settings.upToDate")}
          </span>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" className="h-11 px-4" disabled={!dirty || busy} onClick={() => setForm(initial)}>
              {t("settings.discard")}
            </Button>
            <Button type="submit" form="settings-form" className="h-11 gap-2 px-6 text-base" loading={busy} disabled={!dirty}>
              {!busy && <SaveIcon aria-hidden />}
              {t("common.save")}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}

/** Every panel stays mounted (so form values and validation survive), only the open one is visible. */
function Panel({ id, active, title, text, children }: { id: string; active: string; title: string; text: string; children: React.ReactNode }) {
  return (
    <section data-section={id} hidden={id !== active} aria-labelledby={`h-${id}`} className="flex flex-col gap-4">
      <div>
        <h2 id={`h-${id}`} className="text-xl font-semibold tracking-tight">
          {title}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{text}</p>
      </div>
      {children}
    </section>
  );
}

function AccountEmail() {
  const { data: me } = useSWR<Me>("/api/auth/me", get);
  return <Input id="account-email" readOnly className="h-11 bg-muted/50" value={me?.user.email ?? ""} />;
}

function Integrations({ data }: { data: FullSettings }) {
  const { t } = useT();
  const { data: me } = useSWR<Me>("/api/auth/me", get);
  const [copied, setCopied] = useState<"url" | "body" | null>(null);
  const webhook = `${window.location.origin}/api/hooks/orders/${data.webhook_token}`;

  async function copy(kind: "url" | "body", text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("common.copied"));
      setCopied(kind);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      toast.error(t("common.copyFailed"));
    }
  }
  const copyIcon = (kind: "url" | "body") =>
    copied === kind ? <CheckIcon aria-hidden className="text-primary" /> : <CopyIcon aria-hidden />;

  return (
    <div className="flex flex-col gap-4">
      <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
        <CardContent className="flex flex-col gap-3">
          <div>
            <Label htmlFor="webhook">{t("settings.webhook")}</Label>
            <p className="mt-1 text-sm text-muted-foreground">{t("settings.webhookHint")}</p>
          </div>
          <div className="flex gap-2">
            <Input id="webhook" readOnly className="num h-11" value={webhook} />
            <Button type="button" variant="outline" className="h-11 min-w-28 gap-2" onClick={() => copy("url", webhook)}>
              {copyIcon("url")}
              {copied === "url" ? t("common.copied") : t("common.copy")}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
        <CardContent className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-medium">{t("settings.payloadTitle")}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{t("settings.payloadText")}</p>
            </div>
            <Button type="button" variant="outline" className="h-11 shrink-0 gap-2" onClick={() => copy("body", EXAMPLE_BODY)}>
              {copyIcon("body")}
              {copied === "body" ? t("common.copied") : t("common.copy")}
            </Button>
          </div>
          <pre className="num overflow-x-auto rounded-xl bg-muted/50 p-4 text-sm leading-relaxed ring-1 ring-border/60" tabIndex={0} lang="en">
            <code>{EXAMPLE_BODY}</code>
          </pre>
        </CardContent>
      </Card>

      <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
        <CardContent className="divide-y">
          <StatusRow title={t("settings.calls")} text={t("settings.callsText")} on={me?.phone_calls_enabled} />
          <StatusRow title={t("settings.demoMode")} text={t("settings.demoModeText")} on={me?.demo_mode} />
        </CardContent>
      </Card>
    </div>
  );
}

function StatusRow({ title, text, on }: { title: string; text: string; on: boolean | undefined }) {
  const { t } = useT();
  return (
    <div className="flex items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="text-sm font-medium">{title}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{text}</p>
      </div>
      {on !== undefined && <Badge variant={on ? "default" : "outline"}>{t(on ? "settings.on" : "settings.off")}</Badge>}
    </div>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; lang?: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-xl bg-muted/60 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          lang={o.lang}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-9 min-w-20 rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:text-foreground",
            value === o.value && "bg-background font-medium text-foreground shadow-sm ring-1 ring-border",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function AccountPanel() {
  const { t, lang, setLang } = useT();
  const { theme, setTheme } = useTheme();
  const logout = useLogout();
  return (
    <div className="flex flex-col gap-4">
      <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
        <CardContent className="divide-y">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-5">
            <div>
              <p className="text-sm font-medium">{t("settings.language")}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{t("settings.prefsText")}</p>
            </div>
            <Segmented
              label={t("settings.language")}
              value={lang}
              onChange={setLang}
              options={[
                { value: "bn", label: "বাংলা", lang: "bn" },
                { value: "en", label: "English", lang: "en" },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-5">
            <div>
              <p className="text-sm font-medium">{t("settings.theme")}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{t("settings.themeText")}</p>
            </div>
            <Segmented
              label={t("settings.theme")}
              value={(theme ?? "system") as "light" | "dark" | "system"}
              onChange={setTheme}
              options={[
                { value: "light", label: t("settings.themeLight") },
                { value: "dark", label: t("settings.themeDark") },
                { value: "system", label: t("settings.themeSystem") },
              ]}
            />
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">{t("nav.logout")}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">{t("settings.signOutText")}</p>
          </div>
          <Button type="button" variant="outline" className="h-11 gap-2" onClick={logout}>
            <LogOutIcon aria-hidden />
            {t("nav.logout")}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
