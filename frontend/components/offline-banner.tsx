"use client";

import { useSyncExternalStore } from "react";
import { WifiOffIcon } from "lucide-react";
import { useT } from "@/lib/i18n";

function subscribe(notify: () => void) {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
}

/** Shown while the browser has no connection. Saves fail with a toast; nothing is queued. */
export function OfflineBanner() {
  const { t } = useT();
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <div
      role="status"
      className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-2 text-center text-sm text-amber-950"
    >
      <WifiOffIcon aria-hidden className="size-4 shrink-0" />
      {t("offline.banner")}
    </div>
  );
}
