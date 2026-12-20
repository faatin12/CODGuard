"use client";

import Image from "next/image";
import { PhoneCallIcon, PiggyBankIcon, ShieldCheckIcon } from "lucide-react";
import { useT, type MessageKey } from "@/lib/i18n";

const POINTS: { icon: typeof ShieldCheckIcon; title: MessageKey; text: MessageKey }[] = [
  { icon: ShieldCheckIcon, title: "login.p1", text: "login.p1t" },
  { icon: PhoneCallIcon, title: "login.p2", text: "login.p2t" },
  { icon: PiggyBankIcon, title: "login.p3", text: "login.p3t" },
];

/** Flat brand-navy half of the login and signup screens (large screens only). */
export function AuthBrandPanel() {
  const { t } = useT();
  return (
    <section className="hidden flex-col justify-between bg-sidebar p-12 text-sidebar-foreground lg:flex">
      <div className="flex items-center gap-3">
        <Image src="/logo.png" alt="" width={36} height={36} priority className="rounded-md bg-white p-1" />
        <span className="text-lg font-semibold tracking-tight text-white">CODGuard</span>
      </div>

      <div className="flex max-w-md flex-col gap-8">
        <h2 className="text-3xl leading-tight font-semibold tracking-tight text-balance text-white">{t("app.tagline")}</h2>
        <ul className="flex flex-col gap-5">
          {POINTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex items-start gap-3">
              <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-sidebar-primary" />
              <span>
                <span className="block font-medium text-white">{t(title)}</span>
                <span className="block text-sm text-sidebar-foreground/65">{t(text)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <span aria-hidden />
    </section>
  );
}
