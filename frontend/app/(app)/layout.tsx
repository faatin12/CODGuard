import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { AppNav } from "@/components/app-nav";
import { OfflineBanner } from "@/components/offline-banner";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <OfflineBanner />
      <AppHeader />
      <div className="mx-auto flex w-full max-w-7xl flex-1">
        <Suspense>
          <AppNav />
        </Suspense>
        <main className="min-w-0 flex-1 px-4 pt-6 pb-24 lg:pb-6">{children}</main>
      </div>
    </>
  );
}
