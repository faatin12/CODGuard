"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckIcon, ClockIcon, CodeXmlIcon, CopyIcon } from "lucide-react";
import { toast } from "sonner";
import useSWR from "swr";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { GUIDES, type Guide } from "@/lib/integration-guides";
import { get } from "@/lib/api";
import { useT } from "@/lib/i18n";
import type { FullSettings } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function IntegrationsPage() {
  const { t, lang } = useT();
  const { data } = useSWR<FullSettings>("/api/seller/settings", get);
  const [id, setId] = useState(GUIDES[0].id);
  const guide = GUIDES.find((g) => g.id === id) ?? GUIDES[0];
  const url = data ? `${window.location.origin}/api/hooks/orders/${data.webhook_token}` : "https://…/api/hooks/orders/<token>";

  return (
    <div className="flex flex-col gap-8 animate-in fade-in-0 slide-in-from-bottom-2 duration-500">
      <PageHeader
        title={t("integrations.title")}
        description={t("integrations.text")}
        actions={
          <Button variant="outline" className="h-11" nativeButton={false} render={<Link href="/settings#integrations" />}>
            {t("integrations.myUrl")}
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[17rem_1fr]">
        <nav aria-label={t("integrations.title")} className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
          {GUIDES.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-current={g.id === id ? "true" : undefined}
              onClick={() => setId(g.id)}
              className={cn(
                "flex shrink-0 items-center gap-3 rounded-2xl bg-card p-3 text-left shadow-sm ring-1 ring-border/60 transition-all hover:-translate-y-0.5 hover:shadow-md hover:ring-primary/30 lg:shrink",
                g.id === id && "bg-gradient-to-r from-primary/15 to-primary/5 ring-primary/40",
              )}
            >
              <Logo guide={g} />
              <span className="min-w-0">
                <span className="block text-sm font-medium">{g.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{g.tag[lang]}</span>
              </span>
            </button>
          ))}
        </nav>

        <GuideView key={guide.id} guide={guide} url={url} />
      </div>
    </div>
  );
}

function Logo({ guide, size = "size-9" }: { guide: Guide; size?: string }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center gap-1 rounded-xl bg-white shadow-sm ring-1 ring-border/60", size, guide.logos && guide.logos.length > 1 && "w-auto px-2")}>
      {guide.logos ? (
        guide.logos.map((l) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={l} src={`/integrations/${l}.svg`} alt="" className="size-5" />
        ))
      ) : (
        <CodeXmlIcon aria-hidden className="size-5 text-neutral-700" />
      )}
    </span>
  );
}

function GuideView({ guide, url }: { guide: Guide; url: string }) {
  const { t, lang } = useT();
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
        <CardContent className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <Logo guide={guide} size="size-11" />
            <div className="min-w-0">
              <h2 className="text-xl font-semibold tracking-tight">{guide.name}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{guide.summary[lang]}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-1">
              <ClockIcon aria-hidden className="size-3" />
              {t("integrations.minutes", { n: String(guide.minutes) })}
            </Badge>
            <Badge variant="secondary">{t("integrations.preview")}</Badge>
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
        <CardContent>
          <ol className="flex flex-col gap-5">
            {guide.steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="num grid size-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-primary/25 to-primary/10 text-sm font-semibold text-primary ring-1 ring-primary/20">{i + 1}</span>
                <div className="min-w-0">
                  <h3 className="text-sm font-medium">{s.title[lang]}</h3>
                  <p className="mt-0.5 text-sm text-muted-foreground">{s.text[lang]}</p>
                </div>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      {guide.snippets?.map((s) => <Snippet key={s.label} label={s.label} code={s.code.replaceAll("{url}", url)} />)}
    </div>
  );
}

function Snippet({ label, code }: { label: string; code: string }) {
  const { t } = useT();
  const [done, setDone] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(t("common.copied"));
      setDone(true);
      setTimeout(() => setDone(false), 2000);
    } catch {
      toast.error(t("common.copyFailed"));
    }
  }
  return (
    <Card className="rounded-2xl shadow-sm ring-1 ring-border/60">
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-medium">{label}</h3>
          <Button type="button" variant="outline" className="h-11 gap-2" onClick={copy}>
            {done ? <CheckIcon aria-hidden className="text-primary" /> : <CopyIcon aria-hidden />}
            {done ? t("common.copied") : t("common.copy")}
          </Button>
        </div>
        <pre className="num overflow-x-auto rounded-xl bg-muted/50 p-4 text-sm leading-relaxed ring-1 ring-border/60" tabIndex={0} lang="en">
          <code>{code}</code>
        </pre>
      </CardContent>
    </Card>
  );
}
