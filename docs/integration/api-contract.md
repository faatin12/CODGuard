# API Contract

All endpoints are under `/api/`. JSON. Session auth with CSRF, except the two webhooks. Phones are always masked in responses.

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `auth/csrf` | — | sets the csrftoken cookie |
| POST | `auth/login` | `{email, password}` | `{user, seller}` |
| POST | `auth/logout` | — | 204 |
| GET | `auth/me` | — | `{user, seller, demo_mode, phone_calls_enabled}` |
| GET / PATCH | `seller/settings` | settings fields | settings + `learned: {a, p_c, b, p_a, n}` |
| POST | `orders/extract` | `{text}` | `{fields:{name, phone, address, product, price}, missing:[...]}` (nothing saved) |
| POST | `orders` | `{name, phone, address, product, price, profit?, raw_text?}` | `Order` |
| POST | `orders/import` | multipart CSV | `{created, errors:[{row, msg}]}` |
| GET | `orders?status=&recommended=&review=1` | — | `Order[]` (paginated) |
| GET | `orders/{id}` | — | `Order` |
| POST | `orders/{id}/decision` | `{action, note?}` | `Order` |
| POST | `orders/{id}/calls` | `{mode: "web" \| "phone"}` | `{call_id, access_token?}` |
| POST | `orders/{id}/advance` | `{payment_id}` | `Order` |
| POST | `orders/{id}/outcome` | `{outcome: "delivered" \| "returned"}` | `Order` |
| POST | `orders/outcomes/import` | multipart CSV `phone_last3?, order_id, outcome` | `{updated, errors}` |
| GET | `reports/summary?from=&to=` | — | `Summary` |
| POST | `demo/simulate-outcomes` | — | `{updated}` (only when `DEMO_MODE`) |
| POST | `hooks/orders/{webhook_token}` | store order JSON | `{id}` (no session) |
| POST | `hooks/retell` | Retell event | 204 (signature checked) |

```ts
type Action = "ship" | "call" | "advance";
type Order = {
  id: number; source: "paste" | "form" | "csv" | "webhook";
  status: "new" | "assessed" | "calling" | "awaiting_advance" | "shipped" | "delivered" | "returned" | "cancelled";
  buyer: { name: string; phone_masked: string; prior_delivered: number; prior_returns: number };
  product: string; price: number; profit: number;
  address_raw: string; district: string | null; thana: string | null;
  is_control: boolean;
  assessment: null | {
    p_return: number; risk_level: "low" | "medium" | "high";
    ev: { ship: number; call: number; advance: number };
    recommended: Action; uncertain: boolean;
    reasons: { code: string; bn: string; en: string }[];
    final_action: Action | null; overridden: boolean;
  };
  latest_call: null | { mode: "web" | "phone"; status: string; outcome: string | null; corrected_address: string | null };
  advance_payment_id: string | null;
  created_at: string;
};
type Summary = {
  orders: number; delivered: number; returned: number; return_rate: number;
  control_return_rate: number | null; est_saved: number;
  actions: Record<Action, number>; overrides: number;
  advance_by_district: { district: string; asked: number; total: number }[];
};
```

For **control orders** (`is_control`), the API sets `assessment` to null in responses. The seller handles them as usual. This is what makes the pilot comparison valid.

**Store webhook body** (generic, documented on the settings page):

```json
{ "name": "...", "phone": "01XXXXXXXXX", "address": "...", "product": "...", "price": 1200, "profit": 300 }
```
