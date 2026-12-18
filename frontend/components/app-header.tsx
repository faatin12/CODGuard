"use client";

import Link from "next/link";
import { LayoutDashboardIcon, LogOutIcon, PlusIcon, SettingsIcon } from "lucide-react";
import { toast } from "sonner";
import useSWR from "swr";
import { LangToggle } from "@/components/lang-toggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { get, send } from "@/lib/api";
import { useT } from "@/lib/i18n";
import type { Me } from "@/lib/types";

export function AppHeader() {
  const { t, errorText } = useT();
  const { data: me } = useSWR<Me>("/api/auth/me", get);

  async function logout() {
    try {
      await send("/api/auth/logout");
      // A full page load also clears the previous seller's cached orders.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  return (
    <header className="border-b">
      <div className="mx-auto flex h-16 max-w-5xl items-center gap-1 px-4">
        <Link href="/orders" className="mr-auto flex min-w-0 flex-col rounded-sm">
          <span className="text-lg leading-tight font-bold text-primary">CODGuard</span>
          <span className="min-h-4 truncate text-xs text-muted-foreground">{me?.seller?.shop_name}</span>
        </Link>
        <LangToggle />

        {[
          ["/dashboard", "nav.dashboard", LayoutDashboardIcon],
          ["/settings", "nav.settings", SettingsIcon],
        ].map(([href, key, Icon]) => (
          <Link
            key={href as string}
            href={href as string}
            aria-label={t(key as "nav.dashboard")}
            title={t(key as "nav.dashboard")}
            className={buttonVariants({ variant: "ghost", className: "h-11 px-3" })}
          >
            <Icon aria-hidden />
            <span className="max-md:hidden">{t(key as "nav.dashboard")}</span>
          </Link>
        ))}
        <Link href="/orders/new" aria-label={t("nav.new")} className={buttonVariants({ className: "h-11 px-3" })}>
          <PlusIcon aria-hidden />
          <span className="max-sm:hidden">{t("nav.new")}</span>
        </Link>
        <Button
          variant="ghost"
          className="size-11"
          aria-label={t("nav.logout")}
          title={t("nav.logout")}
          onClick={logout}
        >
          <LogOutIcon aria-hidden />
        </Button>
      </div>
    </header>
  );
}
