"use client";

import { TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useT } from "@/lib/i18n";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const { t } = useT();
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Empty className="max-w-md border bg-card py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon" className="size-10 rounded-lg bg-destructive/10 text-destructive">
            <TriangleAlertIcon aria-hidden />
          </EmptyMedia>
          <EmptyTitle className="text-xl">{t("error.title")}</EmptyTitle>
          <EmptyDescription>{t("error.titleText")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button className="h-11 px-6" onClick={reset}>
            {t("common.retry")}
          </Button>
        </EmptyContent>
      </Empty>
    </main>
  );
}
