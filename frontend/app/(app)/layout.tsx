import { Suspense } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { AppTopbar } from "@/components/app-topbar";
import { OfflineBanner } from "@/components/offline-banner";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider style={{ "--sidebar-width-icon": "4rem" } as React.CSSProperties}>
      {/* useSearchParams in the sidebar and top bar needs a Suspense boundary. */}
      <Suspense>
        <AppSidebar />
      </Suspense>
      <SidebarInset className="min-w-0">
        <OfflineBanner />
        <Suspense>
          <AppTopbar />
        </Suspense>
        <main className="mx-auto w-full max-w-7xl min-w-0 flex-1 px-4 py-6 text-sm sm:px-6 lg:py-8">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
