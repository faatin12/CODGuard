# Backend — Django + DRF

### Layout

```
backend/
  manage.py
  config/            settings.py, urls.py, wsgi.py
  core/              Seller, Buyer, Order, Assessment, CallAttempt + admin
    services.py      create_order(), assess_order(), record_outcome()
    api.py           DRF views
    serializers.py
    crypto.py        phone encrypt/hash helpers
  ai/
    extract.py       regex + OpenRouter extraction
    intent.py        OpenRouter chat-intent questions
    address.py       address quality score
    retell.py        create web/phone call, verify webhook
  ml/
    generate.py      synthetic order generator
    train.py         fit logistic regression, write model.joblib + eval report
    features.py      shared feature builder (train and serve use the same code)
    model.joblib
    ASSUMPTIONS.md   every generator assumption, in plain words
    EVAL.md          generated evaluation report
  decision/
    ev.py            EV formulas, uncertainty rule, reasons
  data/
    districts.json   BD districts + thanas (static list)
  requirements.txt
  Dockerfile
```

Keep it to one Django app (`core`) plus plain Python packages (`ai`, `ml`, `decision`). Extra Django apps add nothing here.

### Dependencies

`django`, `djangorestframework`, `psycopg[binary]`, `gunicorn`, `cryptography` (Fernet), `scikit-learn`, `joblib`, `pandas` (training only), `openai` (pointed at OpenRouter), `retell-sdk`, `python-dotenv`.

## Order Services

All entry points call these. Nothing else writes orders.

- `create_order(seller, fields, source, raw_text=None)`: normalize the phone, upsert the Buyer, create the Order, randomly set `is_control`, call `assess_order`, return the order.
- `assess_order(order)`: build features → `p_return` → EV → reasons → save the Assessment.
- `record_outcome(order, outcome)`: set the status. Delivered and returned outcomes feed the learned EV parameters (see [ai-and-decision.md](ai-and-decision.md)).

## Retell Module

- `start_web_call(order)` → `client.call.create_web_call(agent_id, retell_llm_dynamic_variables={...})` → returns the `access_token`.
- `start_phone_call(order)` → `client.call.create_phone_call(from_number, to_number, override_agent_id, retell_llm_dynamic_variables)`.
- `handle_webhook(request)` → verify the `x-retell-signature` header with the SDK's verify helper. On `call_analyzed`, read `call_analysis.custom_analysis_data` (outcome, corrected_address) and the transcript. Update the CallAttempt and Order.

The webhook view is CSRF-exempt and signature-checked. No session.

Full call flow and agent setup: [integration/README.md](../integration/README.md).

## Security and Privacy

- `backend/.env` (separate from the frontend's env) holds `SECRET_KEY`, `PHONE_ENC_KEY` (Fernet), `PHONE_HASH_KEY`, `OPENROUTER_API_KEY`, `RETELL_API_KEY`, `RETELL_AGENT_ID`, `DATABASE_URL`. Never commit `.env`; commit `backend/.env.example`.
- The API never returns a full phone number. It returns the masked form only. The decrypted phone is used only inside `retell.py`.
- Store webhook: `POST /api/hooks/orders/<webhook_token>`. Validate the payload with a serializer and rate-limit with DRF throttling.
- `DEBUG=False` on the VPS. `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, `CSRF_TRUSTED_ORIGINS=[vercel domain]`.

## Admin, Seed Commands and Tests

### Admin

Register all models. Add list filters for `status`, `recommended`, `uncertain`, `overridden`. This becomes the backup review console and the demo debugging tool.

### Seed and demo commands

- `manage.py seed_demo`: demo user, seller settings, 30 past orders for buyers in samples A and C (so history exists), and the 3 sample orders from the project document.
- `manage.py simulate_outcomes`: marks shipped orders delivered/returned using `p_return`. Also exposed as an API endpoint only when `DEMO_MODE=True`.

### Tests

- EV numbers for samples A, B and C.
- Phone regex and masking (the LLM never sees the phone).
- Seller isolation.
- Retell webhook rejects a bad signature.
- `create_order` from each of the 4 sources produces an Assessment.
