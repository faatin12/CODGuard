"use client";

import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t, errorText } = useT();
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-lg border p-4">
      <p>{errorText(error)}</p>
      <Button variant="outline" className="h-11" onClick={onRetry}>
        {t("common.retry")}
      </Button>
    </div>
  );
}
