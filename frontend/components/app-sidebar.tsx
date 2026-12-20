"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  ChevronsUpDownIcon,
  ClipboardCheckIcon,
  LanguagesIcon,
  LayoutDashboardIcon,
  ListIcon,
  LogOutIcon,
  MoonIcon,
  PlugZapIcon,
  PlusIcon,
  SettingsIcon,
  ShieldCheckIcon,
  SunIcon,
  type LucideIcon,
} from "lucide-react";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import useSWR from "swr";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { get, send } from "@/lib/api";
import { useT, type MessageKey } from "@/lib/i18n";
import type { Me } from "@/lib/types";
import { cn } from "@/lib/utils";

type Item = { href: string; label: MessageKey; icon: LucideIcon; chip: string; active: (path: string, review: boolean) => boolean };

const ORDERS_ACTIVE = (p: string, review: boolean) =>
  !review && (p === "/orders" || (p.startsWith("/orders/") && p !== "/orders/new"));

// Overview first, then the daily work (list, its review queue, add), then Settings pinned to the bottom.
const GROUPS: { label: MessageKey; items: Item[]; pinBottom?: boolean }[] = [
  {
    label: "nav.insights",
    items: [{ href: "/dashboard", label: "nav.dashboard", icon: LayoutDashboardIcon, chip: "bg-violet-500/15 text-violet-400", active: (p) => p === "/dashboard" }],
  },
  {
    label: "nav.workspace",
    items: [
      { href: "/orders", label: "nav.orders", icon: ListIcon, chip: "bg-emerald-500/15 text-emerald-400", active: ORDERS_ACTIVE },
      {
        href: "/orders?review=1",
        label: "nav.review",
        icon: ClipboardCheckIcon,
        chip: "bg-amber-500/15 text-amber-400",
        active: (p, review) => p === "/orders" && review,
      },
      { href: "/orders/new", label: "nav.new", icon: PlusIcon, chip: "bg-sky-500/15 text-sky-400", active: (p) => p === "/orders/new" },
    ],
  },
  {
    label: "nav.account",
    pinBottom: true,
    items: [
      { href: "/security", label: "nav.security", icon: ShieldCheckIcon, chip: "bg-indigo-500/15 text-indigo-400", active: (p) => p === "/security" },
      { href: "/integrations", label: "nav.integrations", icon: PlugZapIcon, chip: "bg-cyan-500/15 text-cyan-400", active: (p) => p === "/integrations" },{ href: "/settings", label: "nav.settings", icon: SettingsIcon, chip: "bg-rose-500/15 text-rose-400", active: (p) => p === "/settings" }],
  },
];

export function useLogout() {
  const { errorText } = useT();
  return async function logout() {
    try {
      await send("/api/auth/logout");
      // A full page load also clears the previous seller's cached orders.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/login");
    } catch (error) {
      toast.error(errorText(error));
    }
  };
}

export function AppSidebar() {
  const { t } = useT();
  const path = usePathname();
  const review = useSearchParams().get("review") === "1";
  const { setOpenMobile } = useSidebar();
  const { data: me } = useSWR<Me>("/api/auth/me", get);
  const shop = me?.seller?.shop_name;

  return (
    <Sidebar collapsible="icon" className="border-sidebar-border">
      <SidebarHeader className="relative p-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              className="h-12 hover:bg-transparent group-data-[collapsible=icon]:size-11!"
              render={<Link href="/orders" />}
              tooltip="CODGuard"
              onClick={() => setOpenMobile(false)}
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white">
                <Image src="/logo.png" alt="" width={28} height={28} priority />
              </span>
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="text-base font-semibold tracking-tight text-white">CODGuard</span>
                <span className="min-h-4 truncate text-xs text-sidebar-foreground/60">{shop}</span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="relative px-1">
        {GROUPS.map((group) => (
          <SidebarGroup key={group.label} className={cn(group.pinBottom && "mt-auto")}>
            <SidebarGroupLabel className="text-[0.65rem] font-medium text-sidebar-foreground/50">
              {t(group.label)}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu className="gap-1">
                {group.items.map((item) => {
                  const active = item.active(path, review);
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        render={<Link href={item.href} aria-current={active ? "page" : undefined} />}
                        isActive={active}
                        tooltip={t(item.label)}
                        onClick={() => setOpenMobile(false)}
                        className={cn(
                          "relative h-11 gap-3 rounded-md px-2 text-[0.9rem] text-sidebar-foreground/80 group-data-[collapsible=icon]:size-11! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!",
                          active && "bg-sidebar-accent font-medium text-white",
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-8 shrink-0 place-items-center rounded-md",
                            item.chip,
                          )}
                        >
                          <item.icon aria-hidden className="size-4" />
                        </span>
                        <span>{t(item.label)}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="relative p-3">
        <UserMenu me={me} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function initials(text: string) {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : text.trim().slice(0, 2)).toUpperCase();
}

function UserMenu({ me }: { me?: Me }) {
  const { t, lang, setLang } = useT();
  const { isMobile } = useSidebar();
  const { resolvedTheme, setTheme } = useTheme();
  const logout = useLogout();
  const dark = resolvedTheme === "dark";
  const name = me?.seller?.shop_name || me?.user.email || "";
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                aria-label={t("nav.account")}
                className="h-14 rounded-md bg-sidebar-accent hover:bg-sidebar-accent/80 group-data-[collapsible=icon]:size-11! group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:ring-0"
              />
            }
          >
            <Avatar className="size-8 rounded-lg">
              <AvatarFallback className="rounded-md bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground">
                {name ? initials(name) : "…"}
              </AvatarFallback>
            </Avatar>
            <span className="flex min-w-0 flex-1 flex-col text-left leading-tight">
              <span className="truncate text-sm font-semibold text-white">{me?.seller?.shop_name}</span>
              <span className="truncate text-xs text-sidebar-foreground/60">{me?.user.email}</span>
            </span>
            <ChevronsUpDownIcon aria-hidden className="ml-auto size-4 text-sidebar-foreground/60" />
          </DropdownMenuTrigger>
          <DropdownMenuContent side={isMobile ? "top" : "right"} align="end" className="min-w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>{me?.user.email}</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="min-h-11" onClick={() => setLang(lang === "bn" ? "en" : "bn")}>
              <LanguagesIcon aria-hidden />
              {lang === "bn" ? "English" : "বাংলা"}
            </DropdownMenuItem>
            <DropdownMenuItem className="min-h-11" onClick={() => setTheme(dark ? "light" : "dark")}>
              {dark ? <SunIcon aria-hidden /> : <MoonIcon aria-hidden />}
              {t(dark ? "theme.light" : "theme.dark")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" className="min-h-11" onClick={logout}>
              <LogOutIcon aria-hidden />
              {t("nav.logout")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
