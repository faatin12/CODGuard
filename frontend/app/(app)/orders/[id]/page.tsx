import { Suspense } from "react";
import { OrderView } from "@/components/order-view";
import { Skeleton } from "@/components/ui/skeleton";

// The order id is only known at request time, so the shell shows a placeholder until then.
export default function OrderPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <OrderView />
    </Suspense>
  );
}
