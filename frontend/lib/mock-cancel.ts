import type { Order } from "@/lib/types";

// Mockup: the API has no cancel endpoint yet, so cancelled ids live in this browser only.
// shortcut: lost on another device and ignored by the dashboard; remove when POST /orders/{id}/cancel exists.
const KEY = "codguard.cancelled";

function ids(): number[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
}

export function cancelLocally(order: Order): Order {
  localStorage.setItem(KEY, JSON.stringify([...ids(), order.id]));
  return { ...order, status: "cancelled" };
}

export function applyCancelled(order: Order): Order {
  const done = ["delivered", "returned"].includes(order.status);
  return !done && ids().includes(order.id) ? { ...order, status: "cancelled" } : order;
}
