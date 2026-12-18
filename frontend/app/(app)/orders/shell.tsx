"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import OrdersList from "./list";

// Desktop split view: list left, detail right. On phones they are two full pages.
export function OrdersShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const isList = path === "/orders";
  const isNew = path === "/orders/new";
  if (isNew) return children;
  return (
    <div className="lg:flex lg:gap-6">
      <div className={isList ? "lg:w-[380px] lg:shrink-0" : "max-lg:hidden lg:w-[380px] lg:shrink-0"}>
        <Suspense>
          <OrdersList />
        </Suspense>
      </div>
      <div className={isList ? "max-lg:hidden lg:flex-1" : "min-w-0 lg:flex-1"}>{children}</div>
    </div>
  );
}
