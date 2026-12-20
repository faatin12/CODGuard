import type { Order, OrderStatus } from "@/lib/types";

// Mockup: the API has no cancel endpoint and rejects an outcome change after delivery, so these
// status changes live in this browser only. An override applies only while the server still shows
// the status it replaced, so a real change from the server wins.
// shortcut: lost on another device and ignored by the dashboard; remove when POST /orders/{id}/cancel
// exists and POST outcome is allowed on delivered/returned (ux-flows.md 8.2).
const KEY = "codguard.status";

type Overrides = Record<number, { from: OrderStatus; to: OrderStatus }>;

function read(): Overrides {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}

export function setStatusLocally(order: Order, to: OrderStatus): Order {
  const prior = read()[order.id];
  localStorage.setItem(
    KEY,
    JSON.stringify({
      ...read(),
      [order.id]: { from: prior?.from ?? order.status, to },
    }),
  );
  return { ...order, status: to };
}

export function applyLocalStatus(order: Order): Order {
  const o = read()[order.id];
  return o && o.from === order.status ? { ...order, status: o.to } : order;
}
