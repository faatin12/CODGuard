"use client";

import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

export function ThemeToggle({ className }: { className?: string }) {
  const { t } = useT();
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === "dark";
  return (
    <Button
      variant="ghost"
      className={className ?? "size-11"}
      aria-label={t(dark ? "theme.light" : "theme.dark")}
      title={t(dark ? "theme.light" : "theme.dark")}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      <SunIcon aria-hidden className="hidden size-5 dark:block" />
      <MoonIcon aria-hidden className="size-5 dark:hidden" />
    </Button>
  );
}
