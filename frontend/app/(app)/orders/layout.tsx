import { Suspense } from "react";
import { OrdersShell } from "./shell";

// usePathname needs a Suspense boundary on dynamic routes.
export default function OrdersLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense>
      <OrdersShell>{children}</OrdersShell>
    </Suspense>
  );
}
