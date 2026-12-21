# Backend Implementation Plan

Lane B (backend) plus the Lane C Python code (`ai/`, `ml/`, `decision/`). Written 17 Dec 2026. Update the Status column when a phase's code and tests are on `main`.

Specs: [README.md](README.md) (layout, services), [data-model.md](data-model.md), [ai-and-decision.md](ai-and-decision.md), [../integration/api-contract.md](../integration/api-contract.md), [../integration/README.md](../integration/README.md).

## Build order

Each phase leaves the server runnable and its tests green. Later phases depend on earlier ones.

| # | Phase | Files | Done when | Status |
|---|---|---|---|---|
| 1 | Settings from env | `config/settings.py` | `.env` controls DEBUG, keys, DB; `collectstatic` works; DRF configured; time zone Asia/Dhaka | Done |
| 2 | Models + admin | `core/models.py`, `core/admin.py`, migration | All 5 models in admin with the filters from README | Done |
| 3 | Phone crypto | `core/crypto.py` | normalize, HMAC hash, Fernet encrypt/decrypt, mask; tests | Done |
| 4 | Decision engine | `decision/ev.py` | EV formulas, risk-adjusted rates, learned-rate blend, uncertain rule; A/B/C test | Done |
| 5 | Address score | `ai/address.py`, `data/districts.json` | district/thana match, house/road, landmark, length → 0–1 | Done |
| 6 | Extraction + intent | `ai/extract.py`, `ai/intent.py`, `ai/prompts.py`, `ai/llm.py` | Regex phone/price first, phone masked before LLM; OpenRouter with fallback model; works with no API key | Done |
| 7 | Risk model | `ml/features.py`, `ml/generate.py`, `ml/train.py`, `ml/model.py`, `ASSUMPTIONS.md`, `EVAL.md`, `model.joblib` | Trained model + eval report with policy comparison | Done (synthetic data: AUC 0.750, see `ml/EVAL.md`) |
| 8 | Services | `core/services.py` | `create_order`, `assess_order`, `record_outcome`, `learned_params`, `summary` | Done |
| 9 | API | `core/api.py`, `core/serializers.py`, `core/urls.py` | Every endpoint in the API contract; seller isolation via one base class | Done |
| 10 | Retell | `ai/retell.py`, webhook view | web/phone call creation, signature check, `call_analyzed` → CallAttempt + Order | Signature check tested with the real SDK; needs Retell keys and an agent for a live call |
| 11 | Demo commands | `core/management/commands/seed_demo.py`, `simulate_outcomes.py` | Demo seller, history, samples A/B/C | Done |
| 12 | Tests | `core/tests/` | The list in README "Tests" | Done, 81 tests pass |

## Decisions made while planning

Recorded here and in the matching spec doc.

1. **Call and advance rates depend on risk.** With fixed seller defaults, EV_call and EV_adv are the same for every order (154 and 140.75 with the defaults), so "advance" could never win. The defaults now describe a typical medium-risk order (p = 0.45, Sample B). For other orders each rate is shifted in logit space: `logit(x) = logit(x_default) + s·(logit(p) − logit(0.45))`, with s = 0.6 (a, negative), 0.6 (p_c), 0.4 (b, negative), 0.3 (p_a). These slopes reproduce the project document's table (A → ship, B → call, C → advance). Details in [ai-and-decision.md](ai-and-decision.md#risk-adjusted-rates).
2. **Reasons use both directions.** The top 3 features by |coef × standardized value| are shown, each with a "raises risk" or "lowers risk" sentence. A low-risk order then gets reasons too ("repeat buyer with past deliveries").
3. **Intent fallback is a keyword classifier**, not all-zeros. The Round 1 document promised "our own text classifier" as the fallback, and it keeps the offline demo meaningful.
4. **`orders/extract` returns the full phone.** It is the seller's own pasted text echoed back and is not stored. Everything that reads stored data returns the masked phone only.
5. **Status after a confirmed call stays `assessed`.** The seller then presses Ship (`decision` with `ship`). A repeated `decision` call after the first only moves the status; it does not change `final_action` or `overridden`.
6. **New endpoint `POST orders/{id}/address`** to accept a corrected address from a call. The order is not re-assessed (the decision was already made).
7. **No pandas.** Training uses numpy + scikit-learn only; one fewer large dependency.
8. **Demo sample phones are never control orders** when `DEMO_MODE=1`, so the live demo always shows a recommendation.
9. **Unauthenticated requests get 401**, not DRF's default 403, so the frontend's "401 → /login" rule works.
10. **UX API gaps closed (21 Dec).** Added `POST orders/{id}/cancel`, `Order.call_count`, `Order.events` (derived from stored timestamps without a new table; control orders never expose `recommended` or `overridden`), `Extracted.duplicate_of`, `GET orders/duplicate?phone=` (server-side `phone_hash` lookup across active orders), `?overridden=1` on `GET orders`, `Buyer.blocked_by_seller` + `POST buyers/{id}/block` (warning flag only), `POST seller/webhook/rotate`, `POST auth/password`, and resetting `calling` → `assessed` when Retell reports `call_ended` with `call_status: error` and no outcome. `record_outcome` already allows switching `delivered`/`returned`.

## Open items

- OpenRouter model ids: waiting on the extraction check (overview.md urgent action 4). Code reads them from env.
- Retell conversational vs DTMF: decided outside the code; the webhook handles both, since the outcome comes from post-call analysis.
- Real `call_cost` once Retell pricing is known (data-model.md default 3.5).
