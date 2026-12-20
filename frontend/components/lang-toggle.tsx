"use client";

import { LanguagesIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

export function LangToggle() {
  const { lang, setLang } = useT();
  const next = lang === "bn" ? "en" : "bn";
  return (
    <Button variant="ghost" className="h-11 gap-1.5 px-3" lang={next} onClick={() => setLang(next)}>
      <LanguagesIcon aria-hidden className="size-4" />
      {next === "en" ? "English" : "বাংলা"}
    </Button>
  );
}
