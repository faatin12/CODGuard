# UX Flows

Plan on top of what is built (17 Dec). Sources: [overview.md](overview.md), [frontend.md](frontend.md), [integration/api-contract.md](integration/api-contract.md), and the code in `frontend/`.

**Principles** (each one is a rule for every screen below):

1. Bangla first, English by toggle. Reasons come from the API as `bn` / `en`; the UI never translates them.
2. ASCII digits everywhere (`01712345678`, `৳1,200`, `12 Dec`), so a page never mixes digit systems.
3. Color is never the only risk signal. Risk is always icon + word + percent: `▲ High risk 72%`.
4. The seller always decides. CODGuard recommends; no screen auto-ships, auto-cancels or blocks a buyer.
5. 375px first. Every tap target is `h-11` (44px) or more. One primary action per screen state.
6. Every write has a loading state and a toast on error (no silent failures).

Priority key: **P0** needed for the 21 Dec demo, **P1** do if time allows, **P2** later. Priorities follow the cut order in overview.md (store webhook, phone call, CSV outcome import, learned EV, English toggle are cut first). The English toggle is already built, so it stays free.

Wireframes show English labels so they fit in ASCII. The Bangla strings live in `messages/bn.json`; the label keys are the same.

---

## 1. Information architecture

### 1.1 Screen inventory

| # | Screen | Route | State | Prio | Purpose |
|---|---|---|---|---|---|
| 1 | Login | `/login` | built | P0 | Email + password, "Use demo account" |
| 2 | Orders list | `/orders` | built; filters missing | P0 (filters P1) | Find an order, see what needs a decision |
| 3 | New order | `/orders/new` | built; CSV tab missing | P0 (CSV P1) | Paste chat / form / CSV |
| 4 | Order detail | `/orders/[id]` | built; call panel + timeline missing | P0 | The core screen: assess, decide, call, advance, outcome |
| 5 | Dashboard | `/dashboard` | not built | P0 | Savings report; proves the demo loop closes |
| 6 | Settings | `/settings` | not built | P1 | Costs, probability defaults, advance amount, webhook URL |
| 7 | Not found / error | `not-found`, `error` | default Next | P1 | Friendly page with link to `/orders` |

Overlays (section 4) are not routes.

### 1.2 Navigation model

**Decision:** one nav list, two renderings.

| Width | Rendering | Items |
|---|---|---|
| < 1024px (phone) | Top header (exists) + **bottom tab bar** | Orders, **New** (center, raised), Dashboard, Settings |
| ≥ 1024px (laptop) | Top header + **left sidebar** (icons + labels) | Orders, New order, Dashboard, Settings |

Header on both: logo + shop name (links to `/orders`), `LangToggle`, logout. On phones the header's "New order" button moves into the bottom bar's center slot.

**Why:** a seller on a phone uses a thumb, and the bottom bar is the reachable zone. A laptop judge has width to spare, and a sidebar keeps the split view (section 1.4) uncluttered. Four items fit a 375px bar with labels (no overflow menu needed). Logout stays in the header because it is rare and must not sit next to a daily tap target.

**Phasing:** P0 keeps today's header and adds one text link "Dashboard" to it (the page must be reachable on demo day). The bottom bar and sidebar are P1 (`AppNav` component, shadcn has no nav primitive, so plain `<nav>` + `Link` + lucide icons).

Active item uses `aria-current="page"` plus a filled icon and bold label (not color alone).

### 1.3 Route map

```
/  ──(session?)──► /orders          (no session ► /login)

/login ──login ok / demo──► /orders   (or ?next=<path> after session expiry)

/orders ──[+ New]──► /orders/new
   │  ├─ row tap ──► /orders/[id]
   │  └─ (desktop ≥1024) row tap opens detail in the right pane, URL becomes /orders/[id]
   ├─ nav ──► /dashboard , /settings
/orders/new ──create ok──► /orders/[id]
            ──CSV import ok──► /orders?review=1  (toast "12 created")
            ──duplicate phone──► Dialog ► /orders/[id] of the existing order
/orders/[id] ──back──► /orders   (keeps list filters, they live in the query string)
             ──"New order"──► /orders/new
/dashboard   ──"orders that need you" card──► /orders?review=1
             ──"overrides" card──► /orders?overridden=1  (P2)
/settings    ──save──► stays, toast
any 401      ──► /login?next=<current path>
```

Filters live in the query string (`/orders?status=shipped&recommended=call&review=1`) so back/forward and a shared link restore them. **Why:** the API already takes these exact params.

### 1.4 Desktop split view (decision, REMOVED 20 Dec: see frontend.md "Design system")

At ≥ 1024px `/orders` and `/orders/[id]` share one layout: list on the left (`w-[380px]`), detail on the right. On a phone they are two full-screen pages.

**Why:** a judge on a laptop sees paste → list entry → recommendation without a page change. The `/orders/[id]` URL still works alone (deep link, phone, refresh), so the split is a layout change, not a new route. Implementation: `app/(app)/orders/layout.tsx` renders the list; `[id]/page.tsx` is its `children`; `/orders` with no id shows the "Pick an order" placeholder on the right. **P1** (if cut, desktop shows the two pages as on a phone, nothing breaks).

---

## 2. Core user journeys

### 2.1 Main loop: paste chat → outcome

| Step | Seller does | Screen | System does | Result / next |
|---|---|---|---|---|
| 1 | Taps **New** | `/orders/new` Paste tab | | Textarea + sample buttons |
| 2 | Pastes Messenger chat, taps **Read the chat** | same | `POST orders/extract` (nothing saved) | Form fills below. Missing fields flagged (partial state) |
| 3 | Checks name, phone, address, price; taps **Check this order** | same | `POST orders` → assessment | Redirect to `/orders/[id]` |
| 4 | Reads the risk and recommendation | `/orders/[id]` | | Risk badge, 3 reasons, EV chart, banner if uncertain |
| 5 | Chooses ship / call / advance | `/orders/[id]` | `POST decision`. Different from recommended → optional reason | Status moves (below) |
| 6a | **Call:** taps Call, talks via web call | Call panel | `POST calls`, Retell, webhook sets `latest_call.outcome` | Outcome badge, maybe corrected address |
| 6b | Reads the outcome, accepts address if offered | same | `POST address` | Address updated (score not recomputed) |
| 7 | After call: chooses **Ship** or **Ask for advance** | same | `POST decision` | `shipped` or `awaiting_advance` |
| 8 | **Advance:** copies the Bangla message, sends it on Messenger, pastes the bKash/Nagad TrxID | Advance panel | `POST advance {payment_id}` | `shipped` |
| 9 | Ships the parcel outside the app | | | Status `shipped`; outcome buttons show |
| 10 | Later taps **Delivered** or **Returned** | `/orders/[id]` | `POST outcome` | Terminal. Feeds learned rates and dashboard |

Status path: `new → assessed → (calling →) (awaiting_advance →) shipped → delivered | returned`.

### 2.2 Demo script flow (8 min, laptop, desktop split)

| Min | Judge sees | Seller action | Screen |
|---|---|---|---|
| 0–1 | Problem slide | Open site, tap **Use demo account** (wrong password already shown once in rehearsal, not live) | `/login` → `/orders` |
| 1–4 | Three samples | `/orders/new`, tap **Sample A**, Read, Check; open A = **Ship**. Repeat with B = **Call**, C = **Advance**. Point at the Bangla reasons, the EV bar chart, the badge text | `/orders/new`, `/orders/[id]` |
| 4–6 | Web call | On B tap **Call**. Judge speaks Bangla, gives a corrected address. Outcome badge appears; tap **Use the new address**, then **Ship** | Call panel |
| 6–8 | Dashboard | On C tap **Ship it** (override, type one line reason). Tap **Simulate outcomes** (confirm dialog) on the dashboard; cards, chart and control-vs-CODGuard rate update | `/dashboard` |

Demo-day risks and fallbacks:

- Retell fails → the panel shows "Could not start the call. Phone the buyer yourself" (existing copy path), seller picks Ship or Advance. The story still works.
- Demo orders from the samples use fixed phones (control exemption); do not edit the sample phones live.
- Keep the laptop at ≥ 1280px so the split view shows. Keep a phone open on the same account at 375px for the mobile shot.

### 2.3 First-time use and empty state

1. First login: `/orders` is empty. The empty state is the onboarding: one sentence + one button. No tour, no modal.
2. The seller taps **Add your first order**, lands on Paste tab. Sample buttons are visible so they can try without a real chat (only when `demo_mode`; otherwise a one-line hint).
3. After the first order the list shows 1 row. The dashboard (P0) shows zeros with "Sample data" label only in demo mode.
4. Settings (P1) is never forced. Defaults are pre-filled; learned rates show "not enough orders yet (0 of 20)".

**Why no tour:** sellers are non-technical and in a hurry; the first useful result (a recommendation) is three taps away, which is a better teacher than a tour.

---

## 3. Wireframes

Conventions: `[Button]`, `( ) radio`, `[x] checked`, `▲▲▲` icon in badges is text-bearing, `░░░` skeleton, `┃` marks the split boundary on desktop, `⟶` navigation. Header and nav shown once, then abbreviated as `[HEADER]`.

### 3.1 `/login`

Mobile 375

```
┌───────────────────────────┐
│ CODGuard            [bn|en]│
├───────────────────────────┤
│  Know before you ship     │
│  whether an order will    │
│  come back                │
│                           │
│  Email                    │
│  [_______________________]│
│  Password                 │
│  [_______________________]│
│  (inline error here)      │
│  [        Log in        ] │
│  ───────── or ─────────   │
│  [ Use demo account     ] │
└───────────────────────────┘
```

Desktop: same card, centered, `max-w-sm`, on the page background. No second column. **Why:** nothing else to show; a marketing panel is cost without value for the demo.

"Use demo account" renders only when `NEXT_PUBLIC_DEMO` is set (existing). The language toggle is on the login page because the judge may need English before they log in.

### 3.2 `/orders` list

Mobile 375

```
┌───────────────────────────┐
│ [HEADER]                  │
├───────────────────────────┤
│ Orders                    │
│ [ All ][ Needs your decision (3) ] │  Tabs
│ [Status: All ▾][Action: All ▾]     │  Select ×2 (P1)
│ ┌───────────────────────┐ │
│ │ Rakib H.   01X****678 │ │
│ │ Panjabi · ৳1,200      │ │
│ │ ▲ High risk 72%       │ │  RiskBadge
│ │ [To decide] → Call    │ │  status + recommended
│ └───────────────────────┘ │
│ ┌───────────────────────┐ │
│ │ Nusrat    01X****678  │ │
│ │ Saree · ৳2,500        │ │
│ │ ● Low risk 9%         │ │
│ │ [Shipped]             │ │
│ └───────────────────────┘ │
│ [Previous]      [Next]    │
├───────────────────────────┤
│ Orders  New  Dash  Settings│ bottom bar (P1)
└───────────────────────────┘
```

Desktop ≥ 1024, split view (P1)

```
┌──────────────────────────────────────────────────────────────────────┐
│ [HEADER]                                                             │
├─────────┬───────────────────────────┬────────────────────────────────┤
│ Orders  │ Orders          [+ New]   │  Order #41            [Shipped]│
│ New     │ [All][Needs decision (3)] │  ▲ High risk 72%               │
│ Dash    │ [Status ▾][Action ▾]      │  We recommend: Call first      │
│ Settings│ ┌───────────────────────┐ │  Why: 1) ... 2) ... 3) ...     │
│         │ │▌Rakib H. 01X****678   │ │  [EV chart]                    │
│         │ │ ▲ High 72%  To decide │ │  What will you do?             │
│         │ ├───────────────────────┤ ┃  [Call first] [Ship] [Advance] │
│         │ │ Nusrat    01X****678  │ ┃                                │
│         │ │ ● Low 9%    Shipped   │ ┃  Timeline (P1)                 │
│         │ └───────────────────────┘ │                                │
│  sidebar│       list (380px)        ┃        detail pane (rest)      │
└─────────┴───────────────────────────┴────────────────────────────────┘
          ▌ = selected row (also aria-current, not color alone)
```

Without the split (P0 fallback) desktop shows the same list in a `max-w-5xl` column as a `Table` (columns: Buyer, Product, Price, Risk, Status, Action).

Row content rule: phone masked (as the API sends it), risk as text + percent, status as `Badge` with text. The recommended action shows as text only while status is `new`/`assessed`. Control orders show no risk and no recommendation: `Comparison order` in their place.

### 3.3 `/orders/new`

Mobile 375, Paste tab

```
┌───────────────────────────┐
│ [HEADER]                  │
│ New order                 │
│ [Paste chat][Form][CSV]   │  Tabs (CSV is P1)
│ Messenger chat            │
│ Paste your chat with the  │
│ buyer. We pick out the    │
│ name, phone, address, price│
│ Samples: [A][B][C]        │  demo only
│ ┌───────────────────────┐ │
│ │ (textarea, 8 rows)    │ │
│ └───────────────────────┘ │
│ [   Read the chat       ] │
│ ───────────────────────── │  appears after Read
│ Check the details         │
│ ⚠ Not found: phone        │  partial state, Alert
│ Name      [_____________] │
│ Mobile    [_____________] │
│ Address   [_____________] │
│ ⚠ Address incomplete      │
│ Product   [_____________] │
│ Price ৳   [_____________] │
│ Quantity  [_____________] │
│ Profit ৳  [_____________] │  hint: empty = default
│ [   Check this order    ] │
└───────────────────────────┘
```

Desktop: same content, `max-w-2xl`. Two columns once the form shows: chat on the left (stays visible so the seller can compare), fields on the right. **Why:** on a laptop the seller can read the chat while fixing a field; on a phone there is no room, so it stacks.

Form tab: only the fields block, empty. CSV tab (P1):

```
│ [Paste chat][Form][CSV]   │
│ Upload a CSV (max 500 rows)│
│ Header: name,phone,address,│
│ product,price[,profit,     │
│ quantity]                  │
│ [ Download template ]      │
│ [ Choose file ]  orders.csv│
│ [      Import           ] │
│ Result: 12 created         │
│ Errors (2):                │
│  row 4  phone is not valid │
│  row 9  price is missing   │
```

CSV result is a list, not a toast, because row errors must stay readable while the seller fixes the file.

### 3.4 `/orders/[id]`

Mobile 375: one column, top to bottom. The seller meets the recommendation first and the action buttons last, with no sticky bar (**why:** a sticky bar hides the reasons on a 375px screen, and reasons are the product).

```
┌───────────────────────────┐
│ [HEADER]                  │
│ ‹ All orders              │
│ Order #41        [To decide]│  status Badge
│ ┌───────────────────────┐ │
│ │ ▲ High risk · 72%     │ │  RiskBadge: icon+word+%
│ │ We recommend          │ │
│ │ CALL FIRST            │ │
│ │ Why                   │ │
│ │ ↑ Raises: new buyer, night order │
│ │ ↑ Raises: address incomplete     │
│ │ ↓ Lowers: 3 past deliveries      │
│ └───────────────────────┘ │
│ ┌ Your call ────────────┐ │  Alert, only if uncertain
│ │ Top two earn almost   │ │
│ │ the same.             │ │
│ └───────────────────────┘ │
│ Expected earnings         │
│ Ship    ████░░░  ৳120     │  EvChart
│ Call    ██████░  ৳210     │
│ Advance ███░░░░  ৳90      │
│ ─ What will you do? ───── │  OrderActions
│ [ Call first ] (primary)  │
│ [ Ship it ]               │
│ [ Ask for the delivery charge ] │
│ ─ Call panel (when calling)│
│ ─ Advance panel (when awaiting) │
│ ─ Order details ───────── │
│ Rakib H · 01X****678      │
│ Panjabi ×1 · ৳1,200       │
│ Profit ৳300               │
│ Address ...               │
│ Past orders: 3 delivered, │
│ 1 returned                │
│ ─ Timeline (P1) ───────── │
└───────────────────────────┘
```

Desktop ≥ 1024 (detail pane, or full page if no split): two columns inside the pane.

```
┌──────────────────────────────────────────────────────────┐
│ ‹ All orders      Order #41                    [To decide]│
├───────────────────────────┬──────────────────────────────┤
│ RiskBadge  ▲ High 72%     │ What will you do?            │
│ We recommend: CALL FIRST  │ [Call first][Ship][Advance]  │
│ Why (3 reasons)           │ (override note appears here) │
│ Your call banner          │ Call panel / Advance panel   │
│ EV chart                  │ Order details                │
│                           │ Timeline (P1)                │
└───────────────────────────┴──────────────────────────────┘
  left = "what the model says"   right = "what you do"
```

**Why two columns on desktop:** the left column is read-only evidence, the right is where the hands go; the call panel opens next to the reasons, so the seller can read the address while talking.

**Call panel** (inline card, P0, in the right column on desktop, in flow after the buttons on mobile):

```
┌ Call the buyer ───────────┐
│ Status: ● Connecting…     │   connecting / talking / ended
│ Agent speaking  ▮▮▯       │   indicators from SDK events
│ Buyer speaking  ▯▯▯       │
│ [ End call ]              │
│ (if mic denied: Alert +   │
│  "Phone the buyer yourself")
│ ───────────────────────── │
│ Result: The buyer corrected│
│ the address               │
│ New: House 12, Road 5 ... │
│ [ Use the new address ]   │
│ [ Call buyer's phone ] P2 │
└───────────────────────────┘
```

State words ("Connecting", "Talking", "Ended") always accompany the dot. **Why inline, not modal:** the seller must still see risk reasons and the address during the call.

**Advance panel** (exists): Bangla message card (always Bangla, `lang="bn"`) with Copy, Payment ID field, **Payment received, ship it**, ghost **Ship without the advance**. P1 adds **Cancel order** and a "waiting 2 days" line (section 6).

**Outcome** (exists): two buttons **Delivered** / **Returned**, side by side, equal weight. **Why equal:** neither is the "right" answer; a highlighted default would cause wrong taps.

**Timeline** (P1): vertical list under details, newest first, one line each: `18 Dec 14:02  Chat read`, `14:03  Assessed: Call first (72%)`, `14:05  You chose: Ship (different from recommendation)`, `14:11  Call: no answer`. Needs `events` (section 8).

### 3.5 `/dashboard` (P0)

Mobile 375

```
┌───────────────────────────┐
│ [HEADER]                  │
│ Dashboard      [Sample data]│  Badge, demo mode only
│ [Last 30 days ▾]          │  P1; P0 = all time
│ ┌──────────┐┌──────────┐  │
│ │ Orders   ││ Returns  │  │
│ │ 48       ││ 6        │  │
│ └──────────┘└──────────┘  │
│ ┌──────────┐┌──────────┐  │
│ │ Return   ││ Saved    │  │
│ │ rate 12% ││ ৳4,200   │  │
│ └──────────┘└──────────┘  │
│ ℹ Estimate, from a comparison │
│   group  (or: from expected   │
│   earnings)                   │
│ What you did              │
│ Ship    ██████░ 28        │  bar chart, numbers on bars
│ Call    ███░░░░ 14        │
│ Advance ██░░░░░ 6         │
│ Overrides: 4              │
│ CODGuard vs comparison    │
│ CODGuard   12%  ███       │
│ Comparison 21%  █████     │
│ (n < 5 outcomes: "Not enough│
│  results yet")            │
│ [Simulate outcomes]  demo │
└───────────────────────────┘
```

Desktop: the four cards in one row, then two charts side by side (actions left, control comparison right), simulate button top-right. `advance_by_district` table (P2) below.

The "Saved" card always carries its method in words (`est_saved_method`: "from comparison group" or "from expected earnings"). **Why:** the honesty point in overview.md: the number is an estimate, and judges should see that we know it.

### 3.6 `/settings` (P1)

Mobile 375: one `Card` per group, stacked, one **Save** button at the bottom of each card.

```
┌───────────────────────────┐
│ Settings                  │
│ ┌ Shop ─────────────────┐ │
│ │ Shop name   [_______] │ │
│ │ Advance ৳   [_______] │ │  used in the Bangla message
│ └───────────────────────┘ │
│ ┌ Costs ────────────────┐ │
│ │ Return cost (C) [___] │ │
│ │ Default margin  [___] │ │
│ │ Call cost (k)   [___] │ │
│ │ Advance cost (d)[___] │ │
│ └───────────────────────┘ │
│ ┌ Return rates ─────────┐ │
│ │ Per option: default   │ │
│ │ [ 0.15 ]  learned: 18%│ │
│ │           (23 orders) │ │
│ │ ×4 (a, p_c, b, p_a)   │ │
│ │ Uncertain band [___]  │ │
│ └───────────────────────┘ │
│ ┌ Store webhook (P2) ───┐ │
│ │ https://…/hooks/…     │ │
│ │ [Copy]                │ │
│ └───────────────────────┘ │
└───────────────────────────┘
```

Desktop: two columns of cards (`max-w-4xl`). Plain-language labels first, the symbol (C, k, d) in a small hint after, so a seller is not asked about "p_c". **Why:** the symbols are for judges reading the model; sellers read "What a return costs you".

---

## 4. Overlays

shadcn components installed: `Dialog`, `Alert`, `Sonner (Toaster)`. **No Sheet, Popover or AlertDialog is installed.** Decision: use only `Dialog` and `Alert` and Sonner toasts, add no new primitive. Filters use `Select`, not a sheet. **Why:** fewer parts to style and test before 21 Dec.

Rule: a Dialog is for a decision that is hard to undo or that needs a choice. Information goes to a toast or an inline Alert.

| # | Overlay | Kind | Trigger | Content | Actions | Returns to | Prio |
|---|---|---|---|---|---|---|---|
| O1 | Override reason | Inline panel (exists) | Seller picks an action different from the recommendation | "Why a different choice? (optional)" one-line input, 300 chars | **Confirm: Ship it** / Cancel | Same page. After confirm: status moves, toast "Saved". Cancel: closes panel, no change | P0 |
| O2 | Saved / error toast | Sonner | Any write finishes | "Saved" or the mapped error text (`errorText`) | none (auto-dismiss 4s; errors 8s) | Stays | P0 |
| O3 | Copied toast | Sonner | Copy advance message | "Message copied" / "Could not copy. Select the message and copy it yourself." | none | Stays | P0 |
| O4 | Leave during call | Dialog | Navigate away, close tab (`beforeunload`) while the call state is connecting or talking | "A call is in progress. Leaving ends it." | **Stay** (default focus) / **End call and leave** | Stay: same page. Leave: call ends, goes to target | P0 |
| O5 | Mic permission | Browser native | First call | Browser prompt. If denied: Alert in the call panel with "Allow the microphone in the browser, or phone the buyer yourself." | **Try again** / **Phone the buyer yourself** (hides panel, shows after-call buttons) | Same page | P0 |
| O6 | Duplicate phone | Dialog | `POST orders` response flags an existing recent order for the same phone (section 7.1) | "This number ordered 2 days ago (#38, Shipped). Is this the same order?" | **Open #38** / **Create anyway** (primary only if the old one is open) | Open: `/orders/38`. Create: `/orders/[new id]` | P1 |
| O7 | Simulate outcomes | Dialog | Tap Simulate on dashboard (demo only) | "This marks open demo orders as delivered or returned. Demo data only." | **Run** / Cancel | `/dashboard`, data refreshed, toast "12 updated" | P0 |
| O8 | Cancel order | Dialog | **Cancel order** button (P1) | "Cancel order #41? The buyer is not told. You can still add a new order." | **Cancel the order** (destructive) / **Keep it** | Order page, status `Cancelled`, buttons gone | P1 |
| O9 | Session ended | Toast, then redirect | Any 401 | "Your session ended. Log in again." | none | `/login?next=<path>` | P0 |
| O10 | Offline banner | Inline Alert, sticky under header | `navigator.onLine` false or network error | "No connection. You can read saved pages. Changes are off until you are back online." | **Try again** | Hides when online | P1 |
| O11 | Fix outcome | Inline link | Within 24h of an outcome (P1) | "Wrong? Change to Returned" | one tap, re-posts outcome | Same page | P1 |

Not used and why: no confirm on **Delivered / Returned** (two taps would slow a seller recording 30 parcels; O11 gives an undo instead); no confirm on **Ship it** (it only records a decision, nothing leaves the app); no logout confirm.

---

## 5. State matrix

Legend: rows are states, cells say what the user sees. `Alert` is shadcn `Alert`; `LoadError` is the existing component with a **Try again** button. Offline and loading rules are common (5.7) and not repeated per row unless different.

### 5.1 `/login`

| State | Shown |
|---|---|
| Loading | Submit button disabled with spinner label "Log in…" |
| Empty | Blank fields (initial) |
| Error | Wrong password: inline text under password "The email or password is wrong." Fields keep email, clear password. 429: "Too many wrong passwords. Try again in 15 minutes." submit disabled |
| Partial | n/a |
| Success | Redirect to `?next` or `/orders` |
| Control | n/a |
| Uncertain | n/a |
| Offline | "No connection. Try again." under the form; demo button also disabled |

### 5.2 `/orders`

| State | Shown |
|---|---|
| Loading | 5 `Skeleton` rows in the same height as a card (no layout jump) |
| Empty (no orders ever) | "No orders yet. Add your first one." + **Add your first order** button |
| Empty (filter/review tab) | "No orders are waiting for your decision." + **Clear filters** if any filter is set |
| Error | `LoadError` with **Try again**; if stale data exists, keep it and show an Alert above |
| Partial | Row with no name shows "No name"; an order with no district shows no district line |
| Success | List as in 3.2 |
| Control order row | "Comparison order" instead of risk badge |
| Uncertain | Row carries an extra text tag **Your call** (text, not just color) |
| Offline | Last loaded list stays visible (SWR cache) + O10 banner; pagination disabled when the next page is not cached |

### 5.3 `/orders/new`

| State | Shown |
|---|---|
| Loading | **Read the chat** button disabled with "Reading…"; form hidden until the result |
| Empty | Textarea empty, **Read the chat** disabled |
| Error | Extract failed: toast + keep the textarea text + offer **Fill in the form** link. 400 validation: field-level messages. 409/other: toast |
| Partial | `missing` non-empty: Alert "Not found in the chat: phone" and the empty field gets focus and a red border **plus** the text "Required". Weak address: Alert "This address is incomplete." (does not block submit). `other_phones` non-empty: chips "Use this number" for each (tap fills the phone field) |
| LLM fallback | `llm_used: false`: small note "Read with basic rules. Check every field." **Why:** the regex fallback is weaker and the seller should know to double-check |
| Success | Redirect to `/orders/[id]`; form state cleared in `created()` (Next keeps the page mounted) |
| Control | Not visible here; the seller learns at the order page |
| Uncertain | Not visible here |
| Offline | **Read the chat** and **Check this order** disabled, banner explains. Textarea text is kept (draft saved to `sessionStorage`) |

### 5.4 `/orders/[id]`

| State | Shown |
|---|---|
| Loading | `Skeleton` for badge, card, chart; action area shows 3 skeleton buttons |
| Empty | n/a (an order always has data). 404: "We could not find this order." + link to `/orders` |
| Error | `LoadError`. Write error: toast; panel stays editable |
| Partial | Missing price/profit shows the seller default ("Profit ৳300 (your default)"). Missing district: "Area not found" and the address-weak reason carries it. No `latest_call`: call panel hidden |
| Success | Full page (3.4) |
| Control order (`assessment: null`) | Alert "This is a comparison order" + text. No risk badge, no reasons, no EV chart, no "We recommend". Buttons: Ship / Call / Advance, all equal outline weight, **no** override panel (nothing to override). Status, details, outcome buttons as normal |
| Uncertain band | Alert "Your call: the top two options earn almost the same." The recommended button is **not** filled-primary; the two close options are both shown at equal weight with text "Close call" on each. **Why:** a filled primary button inside an "it's your call" banner contradicts it |
| Offline | Data stays; all action buttons `disabled` with helper line "Back online to continue". **Why:** acting on a stale status could double-record a decision, so we do not queue writes |
| Call in progress | Call panel active; action buttons hidden (status `calling`) |

### 5.5 `/dashboard`

| State | Shown |
|---|---|
| Loading | Skeleton cards + skeleton chart blocks |
| Empty | 0 orders: cards show 0, text "Add orders to see your numbers" + button to `/orders/new`. Comparison chart: "Not enough results yet" |
| Error | `LoadError` per section is overkill; one `LoadError` for the page |
| Partial | `control_return_rate` null: comparison panel shows "Needs 5 results in each group." `est_saved_method: expected` shows the "from expected earnings" label |
| Success | As 3.5 |
| Control / Uncertain | n/a on this screen |
| Offline | Cached numbers + banner; **Simulate outcomes** disabled |

### 5.6 `/settings` (P1)

| State | Shown |
|---|---|
| Loading | Skeleton cards |
| Empty | Learned rates `null`: "Not enough orders yet (3 of 20)" next to each default |
| Error | `LoadError`. Save 400: field-level messages under each input |
| Partial | n/a |
| Success | Toast "Saved"; Save button disabled until the form changes (dirty check) |
| Control / Uncertain | n/a |
| Offline | Form read-only, Save disabled |

### 5.7 Common rules

- **Loading:** never a blank screen; always skeletons shaped like the final content. Buttons say what they are doing ("Saving…").
- **Error copy:** from `error.*` keys; unknown codes fall back to `error.server`. Never show raw status codes or JSON.
- **Offline:** SWR keeps the last data; writes are disabled, never queued.

---

## 6. Order lifecycle

### 6.1 What exists vs what is needed

`OrderActions` renders: `new/assessed` → Decide (or AfterCall); `calling` → text only; `awaiting_advance` → Advance panel; `shipped` → Outcome; others → nothing. Gaps found while planning (each is fixed in the matrix below, API needs in section 8):

1. `calling` is a dead end: if Retell fails or the webhook never arrives, the seller cannot proceed.
2. After a failed call (`no_answer`, `unclear`, `cancelled`) the status returns to `assessed` but `AfterCall` offers only Ship / Advance. No "Call again", no "Cancel order".
3. `awaiting_advance` has no timeout or cancel; an advance that is never paid just sits there.
4. There is no way to move an order to `cancelled` from the UI.
5. `delivered` / `returned` show nothing (no recap, no fix for a wrong tap).

### 6.2 Matrix: status × situation → buttons

`R` = recommended action. "Primary" = filled button. All buttons are `h-11`.

| Status | Situation | Recommended (R) | Buttons shown (in order) | Notes |
|---|---|---|---|---|
| `new`/`assessed` | Normal, R = ship | ship | **Ship it** (primary), Call first, Ask for the delivery charge | Picking call or advance opens O1 (override reason) |
| `new`/`assessed` | Normal, R = call | call | **Call first** (primary), Ship it, Ask for the delivery charge | Call opens the call panel (status → `calling`) |
| `new`/`assessed` | Normal, R = advance | advance | **Ask for the delivery charge** (primary), Call first, Ship it | |
| `new`/`assessed` | Uncertain | any | Top two options at equal weight (outline) tagged "Close call", third option as ghost | No primary. Override reason still asked if the pick ≠ R |
| `new`/`assessed` | Control (`assessment: null`) | none | Ship it, Call first, Ask for the delivery charge, all outline | No override panel. `overridden` stays false |
| `new`/`assessed` | Seller overrides | any | After picking a non-R action: O1 panel → **Confirm: <action>** / Cancel | `overridden=true`, note stored. Shown in timeline and dashboard "Overrides" |
| `new`/`assessed` | Order wrong / duplicate | any | **Cancel order** (ghost, last, P1) → O8 | |
| `assessed`, `final_action = call` | Call not yet made (`latest_call` null) | call | **Start the call** | After a decision of "call" with no call panel, today's text path |
| `calling` | Call live | call | Call panel: **End call**. No decision buttons | |
| `calling` | Webhook late (> 30s after call end) | call | Alert "No result yet." Buttons: **Check again**, **Phone the buyer yourself** (enables Ship / Advance / Call again) | P0: **Why** the demo breaks without it |
| `assessed` after call | Outcome `confirmed` | call | **Ship it** (primary), Ask for the delivery charge | Existing AfterCall |
| `assessed` after call | Outcome `wrong_address` (corrected) | call | **Use the new address** (primary, once), then **Ship it**, Ask for the delivery charge | Address accept does not re-score (API says so); show "Not re-checked" text next to it |
| `assessed` after call | Outcome `no_answer` / `unclear` (**failed call**) | call | **Call again** (primary), **Ask for the delivery charge**, Ship it, **Cancel order** (ghost) | New: Call again and Cancel. Show "Tried 1 time" |
| `assessed` after call | Outcome `cancelled` (buyer cancelled) | call | **Cancel order** (primary), Ship it (ghost, with the text "The buyer said no") | Seller still decides |
| `assessed` | Retell down (`calls_not_configured` / `phone_calls_disabled`) | call | Call button hidden, text "Phone the buyer yourself", then **Ship it**, **Ask for the delivery charge** | This is today's behavior; keep it as the fallback |
| `awaiting_advance` | Waiting, < 24h | advance | Bangla message + **Copy message**, Payment ID field, **Payment received, ship it** (primary), **Ship without the advance** (ghost), **Cancel order** (ghost, P1) | Existing, plus Cancel |
| `awaiting_advance` | **Advance never paid** (> 24h, P1) | advance | Line "Waiting 2 days for the advance". **Send reminder** (copy message again), **Ship without the advance**, **Cancel order** (primary) | Needs `awaiting_since` or `events` |
| `shipped` | Normal | any | **Delivered**, **Returned** (equal weight) | Existing |
| `shipped` | Sent without the advance after override | any | Same + line "Shipped without advance" | Visible in timeline |
| `delivered` | Terminal | any | No buttons. Recap: "Delivered 18 Dec." Link **Fix: change to Returned** for 24h (P1) | |
| `returned` | Terminal | any | No buttons. Recap: "Returned 18 Dec." Link **Fix: change to Delivered** for 24h (P1). Buyer history warning updates | |
| `cancelled` | Terminal | any | No buttons. Recap "Cancelled." | |

**Why Cancel is always ghost or last:** it ends the order and nothing in CODGuard undoes it, so it must not be next to a tap target used in a hurry. It becomes primary only when the data says the order is dead (no answer, never paid).

**Why "Ship without the advance" stays on `awaiting_advance`:** the seller always decides; some buyers pay on delivery regardless. The system records it, it does not block it.

Sequence summary of what each button changes: Ship → `shipped`; Call → `calling`; Advance → `awaiting_advance`; Payment received → `shipped`; Delivered/Returned → terminal; Cancel → `cancelled`.

---

## 7. Edge cases

### 7.1 Duplicate phone

- **Same seller, same phone, open order (new/assessed/calling/awaiting_advance/shipped):** O6 dialog on create. **Why:** double-tapped or re-pasted chats are common on Messenger; a duplicate order double-books stock.
- **Same phone, order closed (delivered/returned):** no dialog. This is a repeat buyer; the order page shows "Past orders: 3 delivered, 1 returned" and the risk model already uses it.
- **Different phone, same name/address:** nothing; too noisy.
- The extract step also returns `other_phones` (extra numbers in chat); these are suggestions only.
- Needs a way for the backend to say "duplicate" (phones are stored masked; match server-side). See section 8.

### 7.2 Repeat buyer with returns ("blocked repeat buyer")

CODGuard never blocks a buyer (overview.md). Design:

- `prior_returns ≥ 2` → an Alert at the top of the order: "This buyer returned 2 of 3 orders." Risk badge already reflects it. All buttons stay.
- P2: seller-side **Mark as blocked** on the buyer. The flag is the seller's own list, set by the seller, never by CODGuard. A blocked buyer's new order gets the banner "You marked this buyer as blocked" and still the full button set. **Why:** the rule is "the seller always decides"; a flag is memory, not enforcement.
- Never hide the order or auto-cancel.

### 7.3 Wrong demo password

- `400 invalid_credentials` → inline "The email or password is wrong." under the password field, `role="alert"`, password cleared, focus on password.
- Repeated tries → `429 too_many_attempts` → "Too many wrong passwords. Try again in 15 minutes." Submit disabled; **Use demo account** still enabled (it needs no password). **Why:** a judge locked out must still get in; the demo account is public by design.
- Do not say which of email or password is wrong (security, and already how the API words it).

### 7.4 Expired session

- Any `401` on a SWR or `send` call → `lib/api.ts` redirects to `/login?next=<path>` (today it redirects without `next`; P0 add `next`) and shows toast O9.
- Writes in flight at the time are lost; the next page load shows the true state.
- `/orders/new`: the textarea and fields are saved in `sessionStorage` on each change (P1), so the pasted chat survives login. **Why:** a seller who pastes a long chat and loses it will not trust the tool.
- Demo account sessions: the cookie lives the whole demo; if it dies, **Use demo account** gets the seller back in one tap.

### 7.5 Retell failure

| Failure | Detected by | Seller sees | Way out |
|---|---|---|---|
| Not configured | `503 calls_not_configured` on `POST calls` | Alert "Calls are not set up." Call button hidden | Phone yourself, then Ship / Advance |
| Phone calls off | `409 phone_calls_disabled` | The phone-call button is hidden (P2 feature); web call still works | |
| Mic denied | SDK error | O5 | Try again / phone yourself |
| Call fails to connect or drops | SDK `error` event | Panel state "Call failed" + **Try again** | Try again / phone yourself |
| Buyer does not answer / unclear | `latest_call.outcome` = `no_answer` / `unclear` | Outcome text, status back to `assessed` | **Call again**, Advance, Ship, Cancel (6.2) |
| Webhook never arrives (on localhost it cannot; the API then asks Retell itself, see integration/README.md) | 2s poll for 30s with no `outcome` | "No result yet." + **Check again** / **Phone the buyer yourself** | Seller continues without it |
| Status stuck in `calling` | Poll ends, `status` still `calling` | Same as above | Needs API (section 8): decision allowed from `calling`, or webhook resets the status on failure |

Always keep the seller on the same page and never lose the recommendation view.

### 7.6 Bangla / English switching

- Toggle in the header (both widths), keeps the page, scroll and form state. No reload. Saved in `localStorage`; default Bangla.
- `LangProvider` sets `<html lang>`; every Bangla string island inside an English page (and the opposite) gets its own `lang` attribute (`lang="bn"` on the advance message).
- API reasons: choose `reasons[].bn` or `.en` at render time. A switch changes them immediately without a refetch.
- Digits: always ASCII. Dates `18 Dec 2026` in English, `১৮ ডিসেম্বর` is **not** used; in Bangla we write `18 ডিসেম্বর 2026`. Money `৳1,200` in both.
- The advance message to the buyer is always Bangla, whatever the UI language (the buyer reads it).
- The Retell agent speaks Bangla regardless of UI language.
- Long Bangla strings break layouts: every button and badge allows wrapping (`whitespace-normal`, `min-h-11`) rather than truncation. Check 375px in Bangla, which is the longer language, before demo.
- Font: `Hind Siliguri` / `Noto Sans Bengali` through `next/font`; line-height ≥ 1.5 for Bangla.
- If `messages/bn.json` lacks a key, fall back to the English string, never to the raw key.

---

## 8. Priority and API needs

### 8.1 Prioritized work (cut order from overview.md applied)

| Pri | Item | Why |
|---|---|---|
| **P0** | `/dashboard` (cards, actions chart, control comparison, **Simulate outcomes** + O7) | In the "must work" loop: "dashboard updates" |
| P0 | Call panel (web call), O4, O5, late-webhook fallback, "Phone the buyer yourself" | In the "must work" loop. Web call stays; phone call is cut #2 |
| P0 | Failed-call buttons in `AfterCall`: **Call again**, Cancel path from `assessed` (if no API for Cancel yet, only Call again + Advance + Ship) | Demo risk: a no-answer call must not dead-end |
| P0 | 401 redirect with `?next`, O9 | Cheap, avoids a demo-day trap |
| P0 | Dashboard link in the header | Reachability |
| P0 | Mobile check at 375px in Bangla for every built screen | Quality floor in frontend.md |
| P0 | Uncertain-band button weights (no primary), control-order equal-weight buttons | Existing behavior is almost there; wording fix |
| P1 | Order filters (status, action) on `/orders` via query string | API supports it already |
| P1 | Bottom tab bar + desktop sidebar | Nav model |
| P1 | Desktop split view for orders list + detail | Judge experience |
| P1 | `/settings` (shop, advance amount, costs, defaults, learned rates) | Cut #4 removes only the learned rates; defaults screen stays |
| P1 | CSV order import tab | Entry point #3 of 4 |
| P1 | Event timeline | Needs `events` |
| P1 | Duplicate-phone dialog (O6) | Needs API |
| P1 | Cancel order (O8), stuck `calling` recovery, advance never paid | Need API |
| P1 | Fix outcome link, offline banner, draft in `sessionStorage` | |
| P2 | Store webhook URL card on `/settings` | Cut #1 |
| P2 | Phone call ("Call buyer's phone"), `phone_calls_enabled` UI | Cut #2 |
| P2 | CSV outcome import (`orders/outcomes/import`) | Cut #3 |
| P2 | Learned rate display polish ("learned: 18% (23 orders)") | Cut #4 (settings defaults remain P1) |
| P2 | Seller-side "Mark as blocked" buyer flag | |
| P2 | `advance_by_district` table, `overridden=1` filter | |

English toggle is cut #5 but already built, so keep it. Do not remove it to save time.

### 8.2 New API fields and endpoints

Everything else in this document works with the contract as written. These do not; each needs a backend change, and the contract in [integration/api-contract.md](integration/api-contract.md) must be updated when it lands.

| Need | Used by | Proposed change | Pri |
|---|---|---|---|
| Stuck `calling` | 6.2, 7.5 | Allow `POST decision` when status is `calling` and the latest call is older than ~60s, **or** have the Retell webhook set the status back to `assessed` on `call_ended` with no/`failed` outcome | P0 |
| Cancel order | O8, 6.2 | `POST orders/{id}/cancel` → `Order` (status `cancelled`); `409 order_closed` if terminal | P1 (P0 if a no-answer call must end in Cancel) |
| Events for timeline and "advance waiting" | Timeline, 6.2 | `Order.events: [{type, at, detail}]` (types: `created`, `assessed`, `decided`, `call_started`, `call_ended`, `address_accepted`, `advance_requested`, `advance_paid`, `shipped`, `outcome`, `cancelled`). Also gives `awaiting_since` | P1 |
| Duplicate phone | O6 | `POST orders` accepts `confirm_duplicate: true`; without it, a same-phone open order returns `409 {"error": "duplicate_phone", "existing": {id, status, created_at}}`. Alternative: put `duplicate_of: {id, status, created_at} \| null` on `Extracted` so the warning shows before submit (preferred, one fewer round trip) | P1 |
| Fix outcome | O11 | Allow `POST outcome` on `delivered`/`returned` within 24h (today `409 order_closed`) | P1 |
| Call attempts | Failed call "Tried 1 time" | `Order.call_count` or `calls: [{mode, status, outcome, at}]` instead of only `latest_call` | P1 |
| Overridden filter | Dashboard link | `GET orders?overridden=1` | P2 |
| Blocked buyer flag | 7.2 | `POST buyers/{id}/block` and `buyer.blocked_by_seller` in `Order.buyer`; requires a buyer id | P2 |
| Login redirect after 401 | 7.4 | None (frontend only) | |

---

## 9. Decisions log (summary)

| Decision | Reason |
|---|---|
| Bottom bar on phone, sidebar on laptop, same four items | Thumb reach on phones; width available on laptops |
| Desktop split of list + detail, one URL per order | Judge sees the whole flow without page changes; deep links and phones still work |
| Detail page has no sticky action bar | A sticky bar covers the reasons on 375px; reasons are the product |
| Two-column detail on desktop: evidence left, actions right | Reading and doing are different jobs; the call panel sits beside the reasons |
| Call panel inline, not a modal | Seller must see risk and address while talking |
| Only `Dialog`, `Alert`, Sonner; no Sheet or Popover | Fewer new parts before the demo; filters work as `Select` |
| No confirm on Delivered/Returned; add a 24h fix link | Speed for batch recording, with a safety net |
| Uncertain band removes the primary button | A filled primary contradicts "it's your call" |
| Control orders get equal-weight buttons and no override panel | Nothing is recommended, so nothing can be overridden |
| Writes are disabled offline, never queued | A stale status could double-record a decision |
| Cancel is ghost, primary only when the order is dead | Irreversible; must not sit under a hurried thumb |
| "Blocked buyer" is a seller flag, never automatic | Rule: the seller always decides; no automatic blocking |
| Demo account stays usable during login lockout | A judge must not be locked out of a public demo |
| Advance message always Bangla | The buyer reads it, not the seller |
| Money and numbers: ASCII digits, `৳` prefix | One page never mixes digit systems |
| Filters in the query string | Back button and shared links restore the view; API params match |
| Saved estimate always labelled with its method | Honesty point: it is an estimate, not a measured saving |
