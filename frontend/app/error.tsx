"use client";

import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const { t } = useT();
  return (
    <main className="mx-auto flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">{t("error.title")}</h1>
      <Button className="h-11" onClick={reset}>
        {t("common.retry")}
      </Button>
    </main>
  );
}
