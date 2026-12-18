"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboardIcon, ListIcon, PlusIcon, SettingsIcon } from "lucide-react";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const ITEMS = [
  ["/orders", "nav.orders", ListIcon],
  ["/orders/new", "nav.new", PlusIcon],
  ["/dashboard", "nav.dashboard", LayoutDashboardIcon],
  ["/settings", "nav.settings", SettingsIcon],
] as const;

// One list, two renderings: bottom bar on phones, left sidebar on laptops.
export function AppNav() {
  const { t } = useT();
  const path = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 flex border-t bg-background lg:static lg:w-48 lg:shrink-0 lg:flex-col lg:gap-1 lg:border-t-0 lg:bg-transparent lg:pt-6 lg:pl-4"
    >
      {ITEMS.map(([href, key, Icon]) => {
        // /orders/new is its own item, so /orders must not light up for it.
        const active = href === "/orders" ? path === href || (path.startsWith("/orders/") && path !== "/orders/new") : path === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs text-muted-foreground hover:bg-muted/60 lg:h-11 lg:flex-none lg:flex-row lg:justify-start lg:gap-3 lg:rounded-md lg:px-3 lg:text-sm",
              active && "font-bold text-primary",
            )}
          >
            <Icon aria-hidden className={cn("size-5", active && "fill-primary/20")} />
            {t(key)}
          </Link>
        );
      })}
    </nav>
  );
}
