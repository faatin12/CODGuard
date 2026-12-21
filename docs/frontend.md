# Frontend — Next.js

### Status (18 Dec 2026)

Built: every screen in the table below, plus the Retell call panel (`CallPanel`), the CSV tab, the status filter on `/orders`, and `not-found` / `error` pages. Header links reach Dashboard and Settings.
Also built (18 Dec): `AppNav` (bottom tab bar on phones, left sidebar at ≥1024px; the header keeps only logo, language and logout), desktop split view for `/orders` + `/orders/[id]` (`orders/layout.tsx` → `shell.tsx` → `list.tsx`), status and action filters stored in the query string, and the 401 redirect to `/login?next=<path>` (login accepts only paths starting with a single `/`).
Mockups (19 Dec, frontend only, until the API has them): failed-call recovery ("Check again" / "Phone the buyer yourself" after a 30 s wait, a hint after no_answer/unclear) and **Cancel order**. Cancel calls `POST /api/orders/{id}/cancel`; on 404/405 it falls back to `lib/mock-status.ts`, which keeps local status overrides in `localStorage` (this browser only, not counted on the dashboard). The same file backs "Tapped the wrong one? Change to Returned/Delivered" on closed orders: it tries `POST outcome`, and on `409 order_closed` records a local override. An override applies only while the server still shows the status it replaced. No 24 h limit yet (no outcome timestamp). Remove the fallbacks when the endpoints land (ux-flows.md 8.2). Logo assets: `public/logo.png`, `app/icon.png`, `app/apple-icon.png`, `app/favicon.ico`.
Event timeline is a mockup too: `Timeline` in `order-view.tsx` rebuilds the steps from order fields, so only "Order added" has a time. Replace it with `Order.events` when the API has it.
Duplicate-phone warning is a mockup: `DuplicateWarning` in `order-form.tsx` matches the last 3 phone digits plus the same name against the newest page of open orders (phones are stored masked). It never blocks submit. Replace with `Extracted.duplicate_of` from the API.
`/orders/new` keeps its draft in `sessionStorage` (`lib/draft.ts`): the pasted chat, the extraction, and the edited fields of each tab. It is cleared when an order is created and when the chat text changes; it clears when the tab closes.
`OfflineBanner` (in the app layout) shows while `navigator.onLine` is false. Writes are not queued: they fail with the "No connection" toast, as ux-flows.md decides.
"Tried N times" after a failed call is a mockup: `lib/mock-calls.ts` counts calls started from this browser (API only has `latest_call`). Replace with `Order.call_count`.
375px Bangla check (20 Dec): `/login`, `/orders`, order pages, `/orders/new`, `/dashboard`, `/settings` have no horizontal overflow, and every button, link and tab is at least 44px tall. Not covered: the open call panel (needs a live Retell call) and a real long Bangla address.
Not built: everything in ux-flows.md section 8.2 that needs a backend change.
Fixed (19 Dec, merged into the redesign 20 Dec): an order stuck in `calling` no longer dead-ends. When no call is running on the device, `CallPanel` shows "no result yet", "Call again", and the Ship / Ask for advance buttons (the API already accepts a decision while `calling`); if calls are not configured the panel hides and the seller phones the buyer. `OrderView` polls every 3 s while `calling`. The order page and list links keep the list's query string (page and filters), so Back returns to the same view. The dashboard shows the comparison group only once the API's method is `control` (5+ results in each group), and Settings calls a rate "learned" only from `min_n` orders on, because below that the backend uses the default. The Decide buttons highlight no action when the recommendation is "uncertain, your call". `Order.final_action` (top level, also set on control orders) replaces `assessment.final_action` in the UI.
Decisions: the dashboard uses plain HTML bars, like the EV chart, instead of Recharts. `CallPanel` wraps the status-keyed `OrderActions` as its child, so the status change to `calling` does not unmount a live call; the actions show whenever no call is running on this device. `send` also accepts `FormData`, for the CSV upload.

### Redesign (20 Dec)

Visual and UX rebuild; behavior and API calls are unchanged. See "Design system" below. Highlights: shadcn `Sidebar` shell (`components/app-sidebar.tsx`, `app-topbar.tsx`) replaces `AppNav`/`AppHeader`; `/orders` is a full-width table (cards on phones) and `/orders/[id]` is its own page; the call flow, advance steps, override note and outcome/cancel confirmations are modals; `Button` has a `loading` prop; pages show skeletons shaped like their content and `Empty` states; `/signup` added (calls `POST /api/auth/register`, see integration/api-contract.md).

### Run it locally

1. Start the backend first ([backend/README.md](backend/README.md)).
2. Copy `frontend/.env.example` to `frontend/.env.local`. `BACKEND_URL` must match the port the backend runs on; if 8000 is taken, use 8001 in both places.
3. In `frontend/`: `npm install`, then `npm run dev`, and open http://localhost:3000.

Restart `npm run dev` after changing `BACKEND_URL`. For `npm run build`, the value is fixed at build time.

### Stack

- Next.js (App Router, TypeScript)
- Tailwind + shadcn/ui (set up with `npx shadcn@latest init`; add components with `npx shadcn@latest add <name>`, which copies them into `components/ui/`)
- SWR for data fetching
- Recharts through the shadcn `Chart` component, for the dashboard. The EV chart is plain HTML: it has three bars with every value printed beside them, so a chart library added weight but nothing to read
- `retell-client-js-sdk` for web calls 
- `next/font` with **Anek Bangla** for Bangla text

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

## Design system

- **Colors** come from `public/logo.png`: emerald (about `#14B37D`) and ink navy (about `#0B1220`). The emerald is the one accent: primary buttons, focus ring, active states; it is a little darker than the logo green in light theme so white button text passes contrast. Other colors are reserved for meaning (risk, status, success/warning/info tokens, chart colors 1-5).
- **Backgrounds and surfaces** follow Linear, Vercel and Stripe: a flat neutral canvas (near-white light, near-black dark, almost no hue), white cards in light and one step lighter in dark, separated by a 1px border, with no card shadows. Only popovers, dropdowns and dialogs are elevated. Radius is 0.5rem. The brand-navy sidebar stays (flat, no glow); its icon chips are flat tinted colors per item. **Why:** the user rejected gradients, glows, blobs and hover-lift as "AI-looking"; the rule is no decoration: no gradients, blur, glow shadows, fake metrics, pulsing or ping animations (one pulse remains: the "Calling" status dot), no page enter animations, and badges only for status and risk.
- **Auth screens**: split layout on large screens: flat navy panel with logo, one headline and three plain value points; form on the plain canvas. Chosen over a centered-only form because it keeps the brand moment without fake data.
- **Fonts**: Plus Jakarta Sans for Latin (modern, readable at small sizes), Anek Bangla as the Bangla fallback in the same stack because Jakarta has no Bengali glyphs (chosen over Hind Siliguri, which read dated next to Jakarta; Anek is a modern variable font, 100–800, with shapes that match a geometric sans), Geist Mono with `tabular-nums` (class `.num`) for amounts, IDs and phones so digits line up.
- **Shell**: shadcn `Sidebar` (`collapsible="icon"`, sheet on phones) with colored icon chips per item, a breadcrumb top bar, language and theme toggles (next-themes, class strategy, default light). Review queue is `/orders?review=1`.
- **States**: every async button uses `loading`; loading pages use skeletons; empty and error states use `Empty`; only dialog and sheet animations from shadcn remain, off under `motion-reduce`.
- **Decision: the orders list/detail split view was removed.** The user found one view with list and detail side by side cramped. `/orders` is now a full-width table and `/orders/[id]` a full page (hero card, recommendation + EV chart, sticky action panel, tabs for details/history/call). This replaces ux-flows.md 1.4.

## Language (Bangla / English)

- Use `messages/bn.json` and `messages/en.json`, a `useT()` hook, and a toggle in the header. No i18n library.
- Bangla is the default.
- The reasons in Bangla and English come from the API (`reasons[].bn` / `.en`), so the frontend does not translate them.
- Show money as `৳1,234`. All numbers, including dates, use ASCII digits in both languages, so one page never mixes two digit styles.
- The advance message is Bangla in both languages, because the buyer reads it.

## Screens

| Route | Purpose | Key parts |
|---|---|---|
| `/signup` | Create a seller account | Shop name, email, password (show/hide, strength hint), confirm password. Calls `POST /api/auth/register`, then goes to `/orders/new`. `email_taken` shows on the email field; other 400 errors show on their fields; 404 means sign-up is closed. |
| `/login` | Session login | Email and password. A "Use demo account" button logs in through `auth/demo`, so no password is in the browser code (only when the `NEXT_PUBLIC_DEMO` env var is set). |
| `/orders/new` | Create an order | 3 tabs: **Paste chat** (textarea → "Extract" → editable fields), **Form**, **CSV upload**. Paste tab has "Sample A / B / C" buttons that fill the demo chats (copy the exact text from `backend/core/demo.py`; the demo history and control-group exemption depend on those phones). Submit → redirect to the order page. |
| `/orders/[id]` | The core screen | Risk badge (low/medium/high plus %), **recommended action card** with 3 Bangla reasons, EV bar chart for the 3 options, an "uncertain, your call" banner, action buttons: Ship / Call / Ask advance in a sticky side panel. The AI call (with a Dialing / In call / Analyzing / Done stepper), the advance steps, the override note and the Delivered / Returned / Cancel confirmations open as modals. Tabs below hold details, history and the call summary. |
| `/orders` | List | Filters for status and recommended action. A **Review** tab shows uncertain orders and orders waiting on a call or advance. Phones shown masked. |
| `/dashboard` | Savings report | Cards: orders, returns, return rate, ৳ saved (estimate). Bar chart of actions taken. Control vs CODGuard return rate. Label: "Sample data" when in demo mode. A "Simulate outcomes" button (demo mode only). |
| `/settings` | Seller settings | Costs (C, k, d, default margin), the 4 probability defaults with "learned: x% (n orders)" next to each, the uncertain band, the store webhook URL with a copy button. |

## Order Page

**Call panel** (shown after the seller presses Call):

1. `POST /api/orders/{id}/calls {mode:"web"}` → returns `access_token`.
2. `retellWebClient.startCall({ accessToken, callId: call_id })` (retell-client-js-sdk 3.x also needs `callId`, which `POST calls` already returns; without it the call fails with "requires the gateway transport and callId"). Show a live call state (connecting / talking / ended). Show the agent and user talking indicators from SDK events.
3. On `call_ended`, poll `GET /api/orders/{id}` every 2 s, for up to 30 s, until `latest_call.outcome` is set. The outcome arrives through the Retell webhook to Django.
4. Show the outcome badge and any corrected address, with an "Accept new address" button.

A second button, "Call buyer's phone", uses `mode:"phone"`. Show it only when the backend reports `phone_calls_enabled`.

**Advance panel:**

- Show a Bangla message template with the amount and the shop name, and a Copy button.
- Show a payment ID field and a Save button. Saving sets the status to `shipped`.

**After pressing Call:** the decision is recorded (`final_action`) and the call dialog opens. The seller can also phone the buyer themselves and choose Ship or Ask for the delivery charge. The page already shows `latest_call.outcome` and the corrected address if they exist, and polls every 3 s while the status is `calling`.

**Control orders** have `assessment: null`. The page explains that the recommendation is hidden on purpose, and still lets the seller choose an action.

**Override:** if the action the seller picks differs from the recommendation, ask for an optional one-line reason. The API stores `overridden=true`.

## Components and Quality Floor

### Components

Use shadcn components as they are: Button, Card, Tabs, Input, Textarea, Label, Select, Badge, Table, Dialog, Alert (the "uncertain, your call" banner), Skeleton (loading states), Chart, Sonner (toasts; shadcn's old Toast component is deprecated). Do not edit files in `components/ui/` unless a fix is needed; build on top of them. Custom components:

- `RiskBadge`
- `EvChart`
- `OrderView`: the order page (recommendation card, details)
- `OrderActions`: the next step for each status (decide, after a call, advance, outcome)
- `OrderForm`: shared by the paste and form tabs
- `AppHeader`, `LangToggle`, `LoadError`
- `CallPanel`

Next.js keeps a page mounted after you navigate away (`cacheComponents`), so a form must clear its own state after submitting. `/orders/new` does this in `created()`.

### Quality floor

- Works at a 375 px width. Sellers use phones; judges use laptops.
- Every button has a loading state, and every API error shows a Sonner toast. No silent failures during the demo.
- Accessibility: labelled inputs, focus states, color is never the only risk signal (always include text).
- Bangla text uses `lang="bn"` on its element so the font and screen readers handle it correctly.

## Pagination

`PaginationBar` (`components/pagination-bar.tsx`) sits under the orders table: "Showing 1–50 of 230", numbered pages (first, last, current ±1, with gaps), previous/next, and a rows-per-page select (10/25/50/100). Page and size live in the query string (`?page=`, `?page_size=`, default 50 is omitted), and any filter or size change goes back to page 1. The backend takes `?page_size=` on `GET /api/orders` (`OrdersPagination`, max 100), so the select is real, not a client-side slice. The bar hides when there are 10 rows or fewer. Known gap: a page past the end (for example a stale link after orders were removed) returns 404 and shows the load-error state.

## Settings page

`/settings` is a settings sidebar plus one view at a time, instead of one long form: **Shop** (name, account email read-only), **Costs** (four ৳ fields with hints), **Risk chances** (four starting probabilities, each with a progress bar toward the `min_n` orders needed before the learned rate replaces it), **Decision rules** (the "your call" band and the comparison share, with a live "X% of new orders skip the recommendation"), **Integrations** (webhook URL and an example request body, both with copy buttons, plus read-only On/Off status for phone calls and demo mode from `/api/auth/me`), **Account** (language, theme and sign out). On phones the sidebar becomes a horizontally scrolling tab strip.

Decisions: one form and one sticky save bar for all sections (the API is one PATCH, and a save bar per section would let half the page go stale). Every panel stays mounted and inactive ones use `hidden`, so values and validation survive switching. The form is `noValidate`: on save we find the first `:invalid` field, open its section and show the browser message there, because the browser cannot show a bubble on a hidden input. A dot on a nav item marks unsaved changes in that section, and Discard resets them. The open section is kept in the URL hash (`/settings#integrations`). Language and theme are device preferences (localStorage), not seller settings, so they are not part of the save. Not built, because the backend has no endpoint: changing the account email or password, regenerating the webhook token, deleting the account.

## Integrations page (mock)

`/integrations` (sidebar, Account group) lists setup guides: Shopify, WooCommerce, Google Sheets (Zapier/Make), Custom API (curl/Node/Python) and Facebook/WhatsApp (paste on New order). Guide content is static data in `lib/integration-guides.ts`, with `{en, bn}` pairs picked by the current language, and the seller's real webhook URL is substituted for `{url}` in snippets.

Decisions: every guide is badged "Preview" because only the generic webhook (`POST /api/hooks/orders/<token>`) exists in the backend. The Shopify Flow, WooCommerce adapter and Zapier steps are unverified against those platforms, and no native connectors are built. Guide text lives in a data file, not `messages/*.json`, to avoid ~100 keys for content that will be replaced when real connectors land.

## Security page (mock)

`/security` (sidebar, Account group) is a split view: a section nav (tabs on phones) with one panel at a time. It shows password change, two-step verification toggle, signed-in devices, webhook token regeneration (confirm dialog) and recent sign-in activity. Everything is static or local state and says "Preview only" via toast: the backend has no password-change, 2FA, session-list or token-rotation endpoints, so none of it persists. Page text is inline `{en, bn}` pairs, not `messages/*.json`, to be replaced when the endpoints exist. Real protections today: login throttling and the register rate limit.

## Chat with the buyer (test stand-in for the call)

`ChatButton` (`components/chat-dialog.tsx`), next to the Call buttons in `CallPanel`, opens a chat dialog. An OpenRouter agent (`backend/ai/chat.py`) reads back product, amount and address; the person at the keyboard types the buyer's replies. When the agent finishes, the outcome and any corrected address are stored like a Retell call's, the order leaves `calling`, and the existing "Use this address" button applies the address. **Decision:** reuse `CallAttempt` (new mode `chat`, `retell_call_id` = `chat-<uuid>`, transcript kept server-side) instead of a new table, so the order page, history and summary need no change. Needs `OPENROUTER_API_KEY`; without it the endpoint answers `chat_unavailable`. Buyer messages are capped at 8 turns, then the outcome is `unclear`. Rate limit: 300 chat turns/hour per seller.

Update (21 Dec): the chat is labelled **Demo** (a mockup of how it might look, not a shipped feature) and opens in a phone-shaped frame. `ChatButton` is also in the desktop `/orders` table, in a last column, for orders in `assessed` or `calling` (phone-size cards have none: the whole card is a link). A wrapper stops click bubbling, because the dialog is a child of the clickable row. Browser-tested with the demo account: greeting, buyer reply, `confirmed` outcome, order refreshed. Bug found in that test: an effect returned the value of `scrollIntoView` and crashed the page; fixed.
