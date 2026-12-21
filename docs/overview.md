# Overview — Urgent Actions, Decisions, Scope

## Urgent Actions (15 Dec)

1. **Commit rule.** The rulebook asks for commits on 8 of the 10 build days. We have no commits from 11 to 14 Dec. Even with commits every day from 15 to 20 Dec, we reach only 6 days. The team leader emails the organizers today to explain the situation and ask how they will treat it. Do not rewrite or backdate commit dates.
2. **Every coder commits and pushes from their own GitHub account every day**, starting today.
3. **Retell Bangla check (1 hour, today).** Test a Bangla voice and Bangla speech recognition in a Retell web call. Decide tonight between:
   - conversational mode (the buyer speaks), or
   - keypad (DTMF) mode with a Bangla voice (press 1, 2 or 3).
4. **OpenRouter extraction check (1 hour, today).** Run 20 real-style Messenger chats in Bangla, English and Banglish through 2–3 candidate models. Choose the cheapest model that gets the phone, address and price right.

## Build Decisions

| Area | Decision | Why |
|---|---|---|
| Backend | Django + Django REST Framework + PostgreSQL | The team knows DRF. Django admin gives a free debug view and review console. |
| Frontend | Next.js (App Router, TypeScript), Tailwind, shadcn/ui, SWR, Recharts. A new build; the Round 1 prototype is not reused. | The prototype UI was weak. |
| LLM | OpenRouter, used only for order extraction and chat-intent questions. Model is set by env var, with one fallback model. | Our own logic does the core work, so the answer to "is this a wrapper?" is clearly no. |
| Voice | Retell AI. The main demo is a **web call** in the browser. A phone call to a judge is a bonus. | Web calls need no BD telephony, cannot fail on the network, and the Retell agent is the same one used for phone calls. |
| Risk model | Logistic regression (scikit-learn). LightGBM is named as the upgrade once real pilot data exists. | Gives calibrated probabilities, its coefficients become the Bangla reasons, and it is easy to defend. |
| EV parameters | The model produces p (return risk). The values a, p_c, b and p_a are seller settings with defaults. Once a seller has 20+ outcomes, they are replaced with that seller's observed rates. | Removes made-up numbers from the decision. |
| Courier | No courier API. "Ship" = the seller marks the order shipped. The seller marks Delivered or Returned (one by one or by CSV). The demo has a "simulate outcomes" button. | No merchant credentials needed. |
| Order input | Paste chat, manual form, CSV upload, generic store webhook. All four call one `create_order()` service. | Four entry points, one code path. |
| Auth | Django session login, with one pre-seeded demo seller. Data is separated per seller in every query. | Backs up our privacy claim at low cost. |
| UI language | Bangla first, with an English toggle. | Sellers read Bangla; judges may want English. |
| Hosting | Frontend on Vercel. Backend and database on a personal VPS (gunicorn + systemd + Caddy for HTTPS, no Docker; see [deploy/](deploy/README.md)). Vercel rewrites `/api/*` to the VPS. | Same-origin cookies, no CORS setup. Retell webhooks need public HTTPS. |

## Scope

**Must work end to end on demo day:**
paste order → extract → score → EV recommendation with Bangla reasons → Retell call → outcome arrives by webhook → seller marks delivered/returned → dashboard updates.

**Cut in this order if behind schedule:**
1. Store webhook
2. Phone call (keep web call)
3. CSV outcome import
4. Learned per-seller EV parameters (keep settings defaults)
5. English toggle

**Not building:** courier booking, SMS sending, payment gateway, fairness audit job (one SQL query in the report instead), shared buyer data between sellers, mobile app.

## Pitch Updates and Honesty Points

### Changes from the Round 1 document

Update the deck, README and video script to match:

- FastAPI → Django + DRF.
- "Jev" → OpenRouter (name the chosen model).
- Local telephony provider with keypad → Retell AI (web call, plus a phone call as a bonus).
- LightGBM → logistic regression for now.
- **Unit economics.** Retell plus international calls cost much more than the ৳3.50 per call in the doc. Update the business slide: the pilot uses Retell; production moves Retell to a local SIP trunk (bring-your-own telephony) to return to roughly ৳4/min. Mark the figure as an assumption.
- README "AI APIs and Models": list OpenRouter (with the model names) and Retell AI.

### Honesty points for judges

- The training data is synthetic, made by our own generator. The model therefore learns the generator's assumptions back. Results prove that **the pipeline works end to end**. They do not prove real accuracy. Real accuracy comes from the pilot with a 20% control group, which is built into the data model (`Order.is_control`).
- All generator assumptions are listed in `backend/ml/ASSUMPTIONS.md`.
- No buyer is ever blocked automatically. The seller always decides.
