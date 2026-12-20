// Mockup: the API only returns the latest call, so call attempts are counted in this browser.
// shortcut: per browser, lost on another device; replace with Order.call_count (ux-flows.md 8.2).
const key = (id: number) => `codguard.calls.${id}`;

export function countCall(id: number) {
  localStorage.setItem(key(id), String(callCount(id) + 1));
}

export function callCount(id: number) {
  return Number(localStorage.getItem(key(id))) || 0;
}
