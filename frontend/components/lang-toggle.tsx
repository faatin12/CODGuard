"use client";

import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

export function LangToggle() {
  const { lang, setLang } = useT();
  const next = lang === "bn" ? "en" : "bn";
  return (
    <Button variant="ghost" className="h-11" lang={next} onClick={() => setLang(next)}>
      {next === "en" ? "English" : "বাংলা"}
    </Button>
  );
}
