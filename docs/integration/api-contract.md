# API Contract

Browsable version: Swagger UI from [`api-docs/openapi.yaml`](../../api-docs/openapi.yaml), see [api-docs.md](api-docs.md). Update both when an endpoint changes.

All endpoints are under `/api/`, **without a trailing slash**. JSON. Session auth with CSRF, except the two webhooks. Stored phones are always masked in responses (`01X****678`); only `orders/extract` echoes the phone the seller just pasted.

- Not logged in → `401`. Validation error → `400` with DRF's `{field: [messages]}`. Action not allowed in the order's current state → `409 {"error": "<code>"}` (`order_closed`, `order_not_callable`, `order_cancelled`, `phone_calls_disabled`, ...).
- Lists are paginated: `{count, next, previous, results}`, 50 per page by default, `?page=2`. `GET /orders` also takes `?page_size=` (max 100).
- `GET /` → redirects (`302`) to `/admin/login/`.
- `GET /api/health` → `{ok: true}` (no auth), for uptime checks.

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `auth/csrf` | — | sets the csrftoken cookie |
| POST | `auth/login` | `{email, password}` | `{user, seller}`. Wrong → `400 {"error": "invalid_credentials"}`; too many tries → `429 {"error": "too_many_attempts"}` |
| POST | `auth/register` | `{shop_name, email, password}` | `201 {user, seller}` and the seller is logged in. `shop_name` 1-120 chars (trimmed), valid email, password must pass Django's validators. Field errors → `400 {field: [messages]}`; email already used (any case) → `400 {"error": "email_taken"}`; more than 5 per hour per IP → `429 {"error": "too_many_attempts"}`. 404 when `REGISTRATION_ENABLED=0` |
| POST | `auth/demo` | — | `{user, seller}` for the demo account, no password. 404 unless `DEMO_MODE=1` |
| POST | `auth/logout` | — | 204 |
| GET | `auth/me` | — | `{user, seller, demo_mode, phone_calls_enabled}` |
| POST | `auth/password` | `{current_password, new_password}` | `204` (session kept alive). Wrong current → `400 {"error": "invalid_credentials"}`; weak → `400 {new_password: [...]}` |
| GET / PATCH | `seller/settings` | settings fields | settings + `webhook_token` + `learned: {a, p_c, b, p_a, n: {a, p_c, b, p_a}, min_n}` (a rate is `null` until there is data) |
| POST | `seller/webhook/rotate` | — | `{webhook_token}` (immediately invalidates the old URL) |
| POST | `buyers/{id}/block` | `{blocked: bool}` | `{id, blocked_by_seller}` (seller-scoped warning flag only; never blocks orders) |
| POST | `orders/extract` | `{text}` | `Extracted` (nothing saved) |
| GET | `orders/duplicate?phone=` | — | `{duplicate_of: null \| {id, status, created_at}}` (newest open order for the same seller and phone) |
| POST | `orders/extract-image` | multipart `image` (PNG/JPG/WebP, max 4 MB) | `{text}`: the transcribed chat, nothing saved. The frontend then sends `text` to `orders/extract`. Not an image → `400`; AI not configured (no `OPENROUTER_API_KEY`/model) → `503 {"error": "ai_not_configured"}`; nothing readable → `422 {"error": "transcribe_failed"}`; 30 per hour per seller → `429` |
| POST | `orders` | `{name, phone, address, product, price, profit?, quantity?, raw_text?}` | `Order` (201). Source is `paste` when `raw_text` is given, else `form`. |
| POST | `orders/import` | multipart `file`: CSV with header `name,phone,address,product,price[,profit,quantity]`, max 500 rows | `{created, errors:[{row, msg}]}` (row 1 = header) |
| GET | `orders?status=&recommended=&review=1&overridden=1` | — | `Order[]` (paginated) |
| GET | `orders/{id}` | — | `Order` |
| POST | `orders/{id}/decision` | `{action, note?}` | `Order` |
| POST | `orders/{id}/calls` | `{mode: "web" \| "phone"}` | `{call_id, access_token?}` (201). 503 `calls_not_configured` without Retell keys; 409 `phone_calls_disabled`. |
| POST | `orders/{id}/chat` | `{call_id?, message?}` (no `call_id` starts a chat) | `{call_id, reply, done, outcome, corrected_address}`. An OpenRouter agent plays the confirmation call in text; a `CallAttempt` with `mode: "chat"` is created and, when `done`, gets the outcome and corrected address exactly like a Retell call. 409 `chat_unavailable` (model failed; nothing saved), `chat_not_found`, `order_not_callable`. |
| POST | `orders/{id}/advance` | `{payment_id}` | `Order` |
| POST | `orders/{id}/outcome` | `{outcome: "delivered" \| "returned"}` | `Order` (also allowed on `delivered`/`returned` to fix a wrong tap; `409 order_cancelled` if cancelled) |
| POST | `orders/{id}/address` | `{address}` | `Order` (accepts a corrected address from a call; not re-assessed) |
| POST | `orders/{id}/cancel` | — | `Order` (`status: "cancelled"`). `409 order_closed` if delivered/returned; `409 order_cancelled` if already cancelled |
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
  buyer: { id: number; name: string; phone_masked: string; prior_delivered: number; prior_returns: number; blocked_by_seller: boolean };
  product: string; quantity: number; price: number; profit: number; // profit falls back to the seller's default margin
  address_raw: string; district: string | null; thana: string | null;
  is_control: boolean;
  final_action: Action | null; // the seller's first choice; also set for control orders
  assessment: null | {
    p_return: number; risk_level: "low" | "medium" | "high";
    ev: { ship: number; call: number; advance: number };
    recommended: Action; uncertain: boolean;
    reasons: { code: string; bn: string; en: string }[];
    final_action: Action | null; overridden: boolean;
  };
  latest_call: null | { mode: "web" | "phone" | "chat"; status: string; outcome: string | null; corrected_address: string | null };
  call_count: number;
  events: { type: "created" | "assessed" | "decided" | "overridden" | "call_started" | "call_ended" | "advance_requested" | "advance_paid" | "shipped" | "outcome" | "cancelled"; at: string | null; detail: string | null }[];
  advance_payment_id: string | null;
  created_at: string;
};
type Summary = {
  orders: number; delivered: number; returned: number; return_rate: number;
  control_return_rate: number | null; est_saved: number;
  est_saved_method: "control" | "expected"; // control: (control rate − CODGuard rate) × resolved orders × return cost, once both groups have 5+ outcomes; expected: sum of (EV of chosen action − EV of shipping)
  actions: Record<Action, number>; overrides: number;
  advance_by_district: { district: string; asked: number; total: number }[];
};
```

```ts
type Extracted = {
  fields: { name: string; phone: string; address: string; product: string; price: number | null; quantity: number };
  missing: ("name" | "phone" | "address" | "product" | "price")[];
  other_phones: string[];  // extra numbers found in the chat
  address_quality: { score: number; weak: boolean; district: string | null; thana: string | null };
  llm_used: boolean;       // false = regex-only fallback
  duplicate_of: null | { id: number; status: Order["status"]; created_at: string }; // newest open order for the same seller and phone
};
```

`return_rate` covers CODGuard (non-control) orders: returned / (delivered + returned). `control_return_rate` is the same for control orders.

For **control orders** (`is_control`), the API sets `assessment` to null in responses. The seller handles them as usual. This is what makes the pilot comparison valid.

**Store webhook body** (generic, documented on the settings page):

```json
{ "name": "...", "phone": "01XXXXXXXXX", "address": "...", "product": "...", "price": 1200, "profit": 300 }
```
