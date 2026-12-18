"use client";

import { useT } from "@/lib/i18n";

// Only visible on laptops (right pane of the split view); phones show the list alone.
export default function PickOrder() {
  const { t } = useT();
  return <p className="py-20 text-center text-muted-foreground">{t("orders.pick")}</p>;
}
