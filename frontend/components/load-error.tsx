"use client";

import { RefreshCwIcon, WifiOffIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ApiError } from "@/lib/api";
import { useT } from "@/lib/i18n";

export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t, errorText } = useT();
  const offline = error instanceof ApiError && error.status === 0;
  return (
    <Empty role="alert" className="border bg-card py-10">
      <EmptyHeader>
        <EmptyMedia variant="icon" className="size-10 rounded-lg bg-destructive/10 text-destructive">
          {offline ? <WifiOffIcon aria-hidden /> : <RefreshCwIcon aria-hidden />}
        </EmptyMedia>
        <EmptyTitle>{t("error.loadTitle")}</EmptyTitle>
        <EmptyDescription>{errorText(error)}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" className="h-11 gap-2" onClick={onRetry}>
          <RefreshCwIcon aria-hidden />
          {t("common.retry")}
        </Button>
      </EmptyContent>
    </Empty>
  );
}
