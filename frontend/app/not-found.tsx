"use client";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

export default function NotFound() {
  const { t } = useT();
  return (
    <main className="mx-auto flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">{t("notfound.title")}</h1>
      <Link href="/orders" className={buttonVariants({ className: "h-11" })}>
        {t("notfound.back")}
      </Link>
    </main>
  );
}
