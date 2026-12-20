"use client";

import { Fragment } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { LangToggle } from "@/components/lang-toggle";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { buttonVariants } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useT, type MessageKey } from "@/lib/i18n";

/** [href, label] pairs for the current route; the last one is the page itself. */
function crumbs(path: string, review: boolean, id?: string): [string | null, MessageKey, Record<string, string>?][] {
  if (path === "/orders/new") return [["/orders", "nav.orders"], [null, "nav.new"]];
  if (path === "/orders") return review ? [["/orders", "nav.orders"], [null, "nav.review"]] : [[null, "nav.orders"]];
  if (id) return [["/orders", "nav.orders"], [null, "order.number", { id }]];
  if (path === "/dashboard") return [[null, "nav.dashboard"]];
  if (path === "/settings") return [[null, "nav.settings"]];
  return [];
}

export function AppTopbar() {
  const { t } = useT();
  const path = usePathname();
  const review = useSearchParams().get("review") === "1";
  const id = /^\/orders\/(\d+)$/.exec(path)?.[1];
  const items = crumbs(path, review, id);

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3 sm:px-5">
      <SidebarTrigger className="size-11 [&_svg]:size-5" aria-label={t("nav.toggle")} />
      <Separator orientation="vertical" className="mx-1 hidden h-5 sm:block" />
      <Breadcrumb className="min-w-0">
        <BreadcrumbList className="flex-nowrap">
          {items.map(([href, label, vars], i) => (
            <Fragment key={label}>
              {i > 0 && <BreadcrumbSeparator className="max-sm:hidden" />}
              <BreadcrumbItem className={i < items.length - 1 ? "max-sm:hidden" : "min-w-0"}>
                {href ? (
                  <BreadcrumbLink render={<Link href={href} />}>{t(label, vars)}</BreadcrumbLink>
                ) : (
                  <BreadcrumbPage className="truncate font-semibold">{t(label, vars)}</BreadcrumbPage>
                )}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
      <div className="ml-auto flex items-center gap-1">
        <Link href="/orders/new" className={buttonVariants({ className: "h-11 gap-1.5 px-4 max-sm:hidden" })}>
          <PlusIcon aria-hidden />
          {t("nav.new")}
        </Link>
        <span className="max-sm:hidden">
          <LangToggle />
        </span>
        <ThemeToggle />
      </div>
    </header>
  );
}
