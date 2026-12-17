# Frontend — Next.js

### Stack

- Next.js (App Router, TypeScript)
- Tailwind + shadcn/ui (set up with `npx shadcn@latest init`; add components with `npx shadcn@latest add <name>`, which copies them into `components/ui/`)
- SWR for data fetching
- Recharts through the shadcn `Chart` component, for the EV bar chart and the dashboard
- `retell-client-js-sdk` for web calls
- `next/font` with **Hind Siliguri** or **Noto Sans Bengali** for Bangla text

Do not add a global state library. Server state lives in SWR; the language choice lives in one React context saved to `localStorage`.

### API access

- Every request goes to a relative `/api/...`. `next.config` rewrites `/api/:path*` to `${BACKEND_URL}/api/:path*`. The browser sees one origin, so the Django session cookie works without CORS.
- One `lib/api.ts` with `get` and `send` functions. `send` reads the `csrftoken` cookie and sets the `X-CSRFToken` header. A 401 response redirects to `/login`.
- Types are written by hand in `lib/types.ts` to match [integration/api-contract.md](integration/api-contract.md). Codegen is not worth it at this size.

### Order of work

1. Scaffold the app, the API helper, login, the layout with the language toggle. Deploy to Vercel on day 1.
2. `/orders/new` paste and form tabs → `/orders/[id]` showing the assessment.
3. Action buttons, override, outcome buttons.
4. Call panel (web call), advance panel.
5. `/orders` list and review tab, `/dashboard`.
6. `/settings`, CSV tab.
7. Polish: mobile layout, empty states, Bangla copy review with Lane D.

## Language (Bangla / English)

- Use `messages/bn.json` and `messages/en.json`, a `useT()` hook, and a toggle in the header. No i18n library.
- Bangla is the default.
- The reasons in Bangla and English come from the API (`reasons[].bn` / `.en`), so the frontend does not translate them.
- Show money as `৳1,234`. Use Bangla digits only in Bangla text blocks. Keep ASCII digits in tables and charts so they are easy to read.

## Screens

| Route | Purpose | Key parts |
|---|---|---|
| `/login` | Session login | Email and password. A "Use demo account" button fills the demo credentials (only when the `NEXT_PUBLIC_DEMO` env var is set). |
| `/orders/new` | Create an order | 3 tabs: **Paste chat** (textarea → "Extract" → editable fields), **Form**, **CSV upload**. Paste tab has "Sample A / B / C" buttons that fill the demo chats (copy the exact text from `backend/core/demo.py`; the demo history and control-group exemption depend on those phones). Submit → redirect to the order page. |
| `/orders/[id]` | The core screen | Risk badge (low/medium/high plus %), **recommended action card** with 3 Bangla reasons, EV bar chart for the 3 options, an "uncertain, your call" banner, action buttons: Ship / Call / Ask advance, an override note field. Below: call panel, advance panel, outcome buttons (Delivered / Returned), event timeline. |
| `/orders` | List | Filters for status and recommended action. A **Review** tab shows uncertain orders and orders waiting on a call or advance. Phones shown masked. |
| `/dashboard` | Savings report | Cards: orders, returns, return rate, ৳ saved (estimate). Bar chart of actions taken. Control vs CODGuard return rate. Label: "Sample data" when in demo mode. A "Simulate outcomes" button (demo mode only). |
| `/settings` | Seller settings | Costs (C, k, d, default margin), the 4 probability defaults with "learned: x% (n orders)" next to each, the uncertain band, the store webhook URL with a copy button. |

## Order Page

**Call panel** (shown after the seller presses Call):

1. `POST /api/orders/{id}/calls {mode:"web"}` → returns `access_token`.
2. `retellWebClient.startCall({ accessToken })`. Show a live call state (connecting / talking / ended). Show the agent and user talking indicators from SDK events.
3. On `call_ended`, poll `GET /api/orders/{id}` every 2 s, for up to 30 s, until `latest_call.outcome` is set. The outcome arrives through the Retell webhook to Django.
4. Show the outcome badge and any corrected address, with an "Accept new address" button.

A second button, "Call buyer's phone", uses `mode:"phone"`. Show it only when the backend reports `phone_calls_enabled`.

**Advance panel:**

- Show a Bangla message template with the amount and the shop name, and a Copy button.
- Show a payment ID field and a Save button. Saving sets the status to `shipped`.

**Override:** if the action the seller picks differs from the recommendation, ask for an optional one-line reason. The API stores `overridden=true`.

## Components and Quality Floor

### Components

Use shadcn components as they are: Button, Card, Tabs, Input, Textarea, Label, Select, Badge, Table, Dialog, Alert (the "uncertain, your call" banner), Skeleton (loading states), Chart, Sonner (toasts; shadcn's old Toast component is deprecated). Do not edit files in `components/ui/` unless a fix is needed; build on top of them. Custom components:

- `RiskBadge`
- `ActionCard`
- `EvChart`
- `CallPanel`
- `AdvancePanel`
- `OutcomeButtons`
- `LangToggle`

### Quality floor

- Works at a 375 px width. Sellers use phones; judges use laptops.
- Every button has a loading state, and every API error shows a Sonner toast. No silent failures during the demo.
- Accessibility: labelled inputs, focus states, color is never the only risk signal (always include text).
- Bangla text uses `lang="bn"` on its element so the font and screen readers handle it correctly.
