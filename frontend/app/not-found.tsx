"use client";

import Link from "next/link";
import { CompassIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useT } from "@/lib/i18n";

export default function NotFound() {
  const { t } = useT();
  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <Empty className="max-w-md border bg-card py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon" className="size-10 rounded-lg bg-muted text-foreground">
            <CompassIcon aria-hidden />
          </EmptyMedia>
          <EmptyTitle className="text-xl">{t("notfound.title")}</EmptyTitle>
          <EmptyDescription>{t("notfound.text")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Link href="/orders" className={buttonVariants({ className: "h-11 px-6" })}>
            {t("notfound.back")}
          </Link>
        </EmptyContent>
      </Empty>
    </main>
  );
}
