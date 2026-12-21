# Backend — Django + DRF

Build order and status: [plan.md](plan.md).

### Layout

```
backend/
  manage.py
  config/            settings.py (reads backend/.env), urls.py, wsgi.py
  core/              Seller, Buyer, Order, Assessment, CallAttempt + admin
    services.py      create_order(), assess_order(), apply_decision(), start_call(),
                     record_call_result(), record_advance(), record_outcome(),
                     learned_params(), summary(), review_only()
    api.py           DRF views (one SellerView base class scopes every query to the seller)
    urls.py          /api/... routes, no trailing slashes
    serializers.py
    auth.py          session auth that answers 401 instead of 403
    crypto.py        phone normalize/hash/encrypt/mask
    demo.py          demo login and Sample A/B/C chats
    simulate.py      demo outcome simulation
    management/commands/  seed_demo, simulate_outcomes, create_retell_agent
    tests/
  ai/
    extract.py       regex + OpenRouter extraction
    intent.py        OpenRouter chat-intent questions, keyword fallback
    address.py       address quality score
    llm.py           OpenRouter JSON call with fallback model
    prompts.py       exact prompts and JSON schemas
    retell.py        create web/phone call, verify webhook, parse events, fetch a call's result
    chat.py          text chat agent (OpenRouter) that stands in for the call in demos
  ml/
    generate.py      synthetic order generator
    train.py         fit logistic regression, write model.joblib + EVAL.md
    features.py      shared feature builder (train and serve use the same code)
    model.py         load model.joblib, score one order
    model.joblib     committed; rebuild with `python -m ml.train`
    ASSUMPTIONS.md   every generator assumption, in plain words
    EVAL.md          generated evaluation report
  decision/
    ev.py            EV formulas, risk-adjusted rates, learned-rate blend, uncertainty rule
    reasons.py       Bangla/English reason sentences
  data/
    districts.json   64 districts + major city areas (static list)
  requirements.txt
  Dockerfile
```

Keep it to one Django app (`core`) plus plain Python packages (`ai`, `ml`, `decision`). Extra Django apps add nothing here.

### Dependencies

`django`, `djangorestframework`, `psycopg[binary]`, `gunicorn`, `cryptography` (Fernet), `dj-database-url`, `python-dotenv`, `scikit-learn` (pulls in numpy and scipy), `joblib`, `openai` (pointed at OpenRouter), `retell-sdk`.

No pandas: training uses numpy only. `openai` and `retell-sdk` are imported lazily, so the app still runs (regex-only extraction, calls disabled) when they or their keys are missing.

## Local Setup (Windows PowerShell)

Needs Python 3.12 or newer (Django 6 requirement; Docker uses 3.13). No Postgres is needed locally: the default is SQLite.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
copy .env.example .env        # then set DEBUG=1; keys may stay empty in development
.\.venv\Scripts\python manage.py migrate
.\.venv\Scripts\python manage.py seed_demo   # demo seller + 33 orders
.\.venv\Scripts\python manage.py runserver
```

On macOS/Linux use `.venv/bin/python`. Admin: http://localhost:8000/admin/ (create an admin with `createsuperuser`).

- **Demo login:** `demo@codguard.app` / `12345678`. Set `DEMO_PASSWORD` in `backend/.env` to change it, then run `seed_demo` again (orders are kept). `seed_demo --reset` rebuilds the demo data.
- **Local admin login:** `admin@codguard.app` / `Admin@CODGuard2026!`. This is a local-development account and should be changed before production use.
- **Tests:** `.\.venv\Scripts\python manage.py test`
- **Startup:** `config/wsgi.py` loads the risk model in a background thread, because the first load takes about 6 s and would otherwise delay the first order after every restart.
- **Retrain the model:** `.\.venv\Scripts\python -m ml.train` (rewrites `ml/model.joblib` and `ml/EVAL.md`; commit both).
- With `DEBUG=1`, empty `PHONE_ENC_KEY` / `PHONE_HASH_KEY` fall back to keys derived from `SECRET_KEY`. With `DEBUG=0` the server refuses to start without them.

## Order Services

All entry points call these. Nothing else writes orders.

- `create_order(seller, fields, source, raw_text=None)`: normalize the phone, upsert the Buyer, create the Order, randomly set `is_control`, call `assess_order`, return the order.
- `assess_order(order)`: build features → `p_return` → risk-adjusted rates → EV → reasons → save the Assessment.
- `apply_decision(order, action, note)`: the **first** action the seller takes is the decision (`final_action`, `overridden`, note). Later calls only move the status, so "Ship" after a confirmed call does not count as an override. Status: ship → `shipped`, call → stays `assessed` until `start_call`, advance → `awaiting_advance`.
- `start_call(order, mode)` / `record_advance(order, payment_id)`: record the decision if none yet, then act. A paid advance sets `shipped`.
- `record_call_result(call, ...)`: from the Retell webhook. `cancelled` → order `cancelled`; any other outcome → back to `assessed` for the seller (confirmed: press Ship; wrong_address: accept the corrected address; no_answer/unclear: shows in the Review tab).
- `update_address(order, address)`: accepts a corrected address; re-scores district/thana but does not re-assess.
- `cancel_order(order)`: marks an order `cancelled` (sets `resolved_at`). Rejects already cancelled (`order_cancelled`) and delivered/returned (`order_closed`).
- `find_open_order_by_phone(seller, phone)`: hashes the normalized phone and finds the seller's newest active order (`new`, `assessed`, `calling`, `awaiting_advance`, `shipped`). Used by `orders/extract` to return `duplicate_of`.
- `set_buyer_blocked(buyer, blocked)`: toggles `Buyer.blocked_by_seller` (per-seller warning flag only; never blocks orders).
- `rotate_webhook_token(seller)`: generates a new `webhook_token`, immediately invalidating the previous URL.
- `record_outcome(order, outcome)`: delivered/returned, from any state except `cancelled`. A later call corrects an earlier one. Outcomes feed the learned EV parameters (see [ai-and-decision.md](ai-and-decision.md)).

All writes that fail because of the order's state raise `ServiceError`; the API answers `409 {"error": "<code>"}`.

## Retell Module

- `start_web_call(order)` → `client.call.create_web_call(agent_id, retell_llm_dynamic_variables={...})` → returns the `access_token`.
- `start_phone_call(order)` → `client.call.create_phone_call(from_number, to_number, override_agent_id, retell_llm_dynamic_variables)`.
- `verify_signature(raw_body, signature)` → the SDK's verify helper on the exact raw body. The webhook view answers 401 when it fails.
- `parse_event(payload)` → on `call_analyzed`, read `call_analysis.custom_analysis_data` (outcome, corrected_address) and the transcript. An unknown outcome becomes `unclear`. A phone call that never connected (`call_status: not_connected` or a `dial_*` disconnection reason) becomes `no_answer`.
- `fetch_event(call_id)` → `call.retrieve`, returns the same `CallEvent` as the webhook. `services.sync_call` uses it in `GET /api/orders/{id}` for an order in `calling` whose call has no outcome, so local demos work without a public webhook URL. Errors are logged and ignored.
- `manage.py create_retell_agent` creates the Retell LLM and agent (see [../integration/README.md](../integration/README.md#retell)).
- **Chat stand-in:** `POST /api/orders/{id}/chat` (`ChatView`, throttle scope `chat`, 300/hour) runs one turn of `ai/chat.py`: OpenRouter plays the agent from the transcript so far and answers `{reply, done, outcome, corrected_address}`. The transcript is kept in a `CallAttempt` with `mode=chat` and `retell_call_id=chat-<uuid>`; when `done`, `record_call_result` stores the outcome like a Retell call. Model failure → 409 `chat_unavailable` and nothing is saved. At most 8 buyer turns, then `unclear`.
- Missing `RETELL_API_KEY`/`RETELL_AGENT_ID` → `POST /calls` answers 503 `calls_not_configured`; a Retell API error → 502 `call_provider_error`.

The webhook (`core.api.retell_webhook`) is a plain CSRF-exempt Django view, signature-checked, no session.

Full call flow and agent setup: [integration/README.md](../integration/README.md).

## Security and Privacy

- `backend/.env` (separate from the frontend's env) holds every backend variable; `backend/.env.example` lists and explains them. Never commit `.env`.
- The API never returns a stored full phone number, only the masked form `01X****123`. The one exception is `orders/extract`, which echoes the phone the seller just pasted (nothing is stored). The decrypted phone is used only inside `retell.py`.
- **Wrong passwords:** 5 tries per account in 15 minutes, then that account waits out the rest of the 15 minutes, even with the right password. A correct login resets the count. The limit is an auth backend (`LoginLimitBackend` in `core/auth.py`), so it covers both `/api/auth/login` and `/admin/`. To unblock at once: `manage.py shell -c "from core.models import LoginAttempt; LoginAttempt.objects.all().delete()"`.
  - Tries are kept in the database, not the cache, because the default cache is separate in each server process and is lost on restart.
  - The limit is per account, not per IP, because behind the Next.js rewrite every request comes from the same few addresses. The cost: a stranger can keep one account blocked by guessing at it. The demo button is not affected.
- **Registration:** `POST /api/auth/register` lets a seller sign themselves up (user with username = lowercased email, plus a `Seller`, created in one transaction, then logged in). Decision: sellers onboard themselves for the demo; `REGISTRATION_ENABLED=0` (default 1) turns it into a 404 for production. Limited to 5 per hour per client IP (DRF `ScopedRateThrottle`, scope `register`), answering `429 {"error": "too_many_attempts"}`. Set `NUM_PROXIES=1` behind Caddy, otherwise every user shares the proxy's IP and one bucket. The counter is in the default per-process cache, so the limit is per worker until a shared cache is configured.
- **Demo password:** the `12345678` default applies only when `DEBUG=1`. With `DEBUG=0` and no `DEMO_PASSWORD`, the demo account has no password and opens only through the demo button (`POST /api/auth/demo`, which needs `DEMO_MODE=1`). Anyone can use that button, so never put real orders in the demo account.
- Store webhook: `POST /api/hooks/orders/<webhook_token>`. Validate the payload with a serializer and rate-limit with DRF throttling.
- `DEBUG=False` on the VPS. `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, `CSRF_TRUSTED_ORIGINS=[vercel domain]`.

## Admin, Seed Commands and Tests

### Admin

Register all models. Add list filters for `status`, `recommended`, `uncertain`, `overridden`. This becomes the backup review console and the demo debugging tool.

### Seed and demo commands

- `manage.py seed_demo [--reset]`: demo user, seller settings, 30 past orders (buyer A: 5 delivered; buyer C: 2 returned; 23 mixed orders played out with the recommended action, about 20% control), then the 3 sample orders from the project document. Seeded RNG and fixed order hours, so the history is the same every run. The 3 samples are scored at the current time; a test checks they give Ship / Call / Advance both at midday and at night.
- `manage.py simulate_outcomes [--email]`: marks shipped orders delivered/returned. The chance used is `p_a` if an advance was paid, `p_c` if a call confirmed, else `p_return`. Also exposed as `POST /api/demo/simulate-outcomes`, only when `DEMO_MODE=1` (404 otherwise).
- Sample A/B/C chats and phones live in `core/demo.py`; the frontend's sample buttons must use the same text. With `DEMO_MODE=1` those phones are never put in the control group.

### Tests

In `core/tests/`. Run with `manage.py test`.

- EV numbers for samples A, B and C, and that the seller defaults give Ship / Call / Advance.
- Phone regex and masking (the LLM never sees the phone).
- Seller isolation.
- Retell webhook rejects a bad signature.
- `create_order` from each of the 4 sources produces an Assessment.
- Regex extraction on every chat in [../test-chats.md](../test-chats.md) (phones, prices, weak addresses, intent).
- Control orders hide the assessment; decision/override/outcome flow; summary and simulate.
