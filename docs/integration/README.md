# Integration — Architecture, OpenRouter, Retell, Deploy

## System Architecture

### System

```
Browser ──> Vercel (Next.js) ──rewrite /api/*──> VPS: Caddy (HTTPS) ──> Django (gunicorn) ──> Postgres
                                                        ^
Retell ── webhook (call_analyzed) ──────────────────────┘
Django ──> OpenRouter (masked chat text)
Django ──> Retell API (create web/phone call)
Browser <──> Retell (web call audio, using access_token from Django)
```

### Repo layout

```
backend/   Django (see docs/backend/), own .env and .env.example
frontend/  Next.js (see docs/frontend/), own .env.local and .env.example
docs/
README.md
```

## OpenRouter

- Use the `openai` Python client with `base_url="https://openrouter.ai/api/v1"` and the API key from env.
- Env vars: `OPENROUTER_MODEL`, `OPENROUTER_FALLBACK_MODEL`. Choose the model through the extraction check on day 1 (see [overview.md](../overview.md)).
- Two calls in total, and both receive text with the phone masked:
  1. **extract**: JSON schema `{name, address, product, price, quantity}`.
  2. **intent**: JSON schema `{accepted_price: bool, hesitant: bool, delay: bool}`, run on the chat text.
- Use a 5 s timeout and 1 retry on the fallback model, then degrade: regex-only extraction, and intent features set to 0.
- Keep the prompts in `backend/ai/prompts.py` and put the exact prompts in the README's AI disclosure.

## Retell

**Setup (Lane C, day 1):**

1. Create a Retell agent with a Bangla voice. Prompt it using dynamic variables: `{{shop_name}}`, `{{buyer_name}}`, `{{product}}`, `{{amount}}`, `{{address}}`.
2. Script: greet, say this is an automated call from `{{shop_name}}`, read out the order and amount, then ask the buyer to confirm, cancel, or correct the address. Do not record without consent. Say this in the opening line, matching the privacy section of the project document.
3. Turn on DTMF input as a backup (1 confirm, 2 cancel, 3 wrong address).
4. Add **post-call analysis** fields: `outcome` (enum confirmed / cancelled / wrong_address / unclear) and `corrected_address` (string).
5. Set the webhook URL to `https://<vps-domain>/api/hooks/retell`.

**Web call flow:**

```
UI "Call" → POST /api/orders/{id}/calls {mode:"web"}
Django → Retell create_web_call(agent_id, dynamic vars) → {call_id, access_token}
Django saves CallAttempt(retell_call_id, status=created), sets order status=calling
UI → retellWebClient.startCall({accessToken})   (judge plays the buyer on the laptop mic)
Retell → POST /api/hooks/retell  call_started / call_ended / call_analyzed
Django verifies the signature, on call_analyzed: CallAttempt.outcome, transcript, corrected_address
       confirmed → order status back to assessed (seller presses Ship → decision "ship")
       cancelled → status=cancelled
       wrong_address → status assessed; UI shows the corrected address, "Accept" → POST /api/orders/{id}/address
       no_answer / unclear → status assessed, order appears in the Review tab
UI polls GET /api/orders/{id} until latest_call.outcome is set
```

**Phone call (bonus):** same flow with `create_phone_call(from_number, to_number=decrypted phone)`. Before the demo, test calling a BD mobile from the Retell number. If it fails or sounds bad, hide the button (`PHONE_CALLS_ENABLED=0` in `backend/.env`; `auth/me` reports it as `phone_calls_enabled`). Phone calls also need `RETELL_FROM_NUMBER`. Retell receives dynamic variables `shop_name, buyer_name, product, amount, address, order_id` and `metadata.order_id`.

**No answer:** the webhook reports a call that is not connected → outcome `no_answer`. The order goes back to the seller's review list. No automatic retry in this build.

**Create the agent with one command (21 Dec):** `cd backend && manage.py create_retell_agent [--webhook-url https://<public-host>/api/hooks/retell]` creates the Retell LLM (prompt with the dynamic variables, `end_call` tool) and the agent (post-call fields `outcome` and `corrected_address`), then prints `RETELL_AGENT_ID` for `backend/.env`. Restart Django afterwards, because settings read the env at start. **Decisions and limits:** Retell has no Bangla language code, so the agent uses `hi-IN` for listening, and speaks with the Indian voice `11labs-Monika` on the `eleven_v3` voice model (Retell's default model cannot speak Bengali; v3 can). Bangla speech recognition will be weak (change with `--language` / `--voice-id`, or edit the agent in the Retell dashboard). Retell cannot reach `localhost`, so the webhook only works with a public URL (`--webhook-url`, or in the dashboard). **Fallback (21 Dec):** `GET /api/orders/{id}` on an order in `calling` asks Retell for the waiting call (`ai.retell.fetch_event`, `services.sync_call`) and stores the result exactly like the webhook would, so local demos need no tunnel. It costs one Retell request per poll while a result is pending; failures are logged and ignored. The text "Chat with the buyer" demo needs neither.

## Deploy

Full step-by-step production guide (Vercel frontend, VPS backend without Docker, every env var): [deploy/README.md](../deploy/README.md).

Short version: the frontend is a Vercel project with root `frontend/` and `BACKEND_URL=https://api.<domain>`. The backend runs on a VPS as gunicorn under systemd behind Caddy, with Postgres on the same machine. Django needs `DEBUG=0`, `SECRET_KEY`, `PHONE_ENC_KEY`, `PHONE_HASH_KEY`, `ALLOWED_HOSTS`, `CSRF_TRUSTED_ORIGINS` (the Vercel origin) and `DATABASE_URL`.

Check this on the first deploy: through the Vercel rewrite, the `Origin` header is the Vercel domain. CSRF must accept it.

**Offline fallback for demo day:** `manage.py runserver` plus `npm run dev` on one laptop, with `BACKEND_URL=http://localhost:8000`. Retell web calls still need internet (bring the hotspot). Rehearse this once on 20 Dec.
