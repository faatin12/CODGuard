# AI and Decision — Extraction, Risk Model, EV

## Order Extraction

1. Regex the BD mobile number first: `(?:\+?88)?0?1[3-9]\d{8}`. Normalize it to `01XXXXXXXXX`.
2. Replace the phone in the text with `<PHONE>` **before** any LLM call, so the buyer's number never goes to OpenRouter.
3. Regex the price (`৳`, `tk`, `taka`, Bangla digits ০–৯ → ASCII).
4. Send the masked text to OpenRouter with a JSON schema: `name, address, product, price, quantity`. Use `response_format` json_schema with temperature 0.
5. If the LLM fails or times out (5 s), return the regex fields only. The seller fills the rest in the form.

The response always returns editable fields. The seller confirms them before the order is created.

## Features and Risk Model

Features (one function, `features.build(order)`, used by both train and serve):

| Feature | Source |
|---|---|
| `is_new_buyer` | no prior orders |
| `prior_returns`, `prior_delivered` | buyer's past orders |
| `address_score` 0–1 | `ai/address.py`: district matched, thana matched, house/road number, landmark, length |
| `is_dhaka` | district |
| `price_log` | order |
| `intent_accepted_price`, `intent_hesitant`, `intent_delay` | `ai/intent.py`, 3 yes/no questions to OpenRouter on the chat (0 if no chat) |
| `hour_night` | created 23:00–06:00 |

**Address score** is pure Python against `data/districts.json`. No LLM.

**Synthetic generator** (`ml/generate.py`): produce 20k orders. Each assumption goes into `ASSUMPTIONS.md`, for example "new buyers outside Dhaka with address score < 0.4 return 45% of the time". Use a fixed seed.

**Training** (`ml/train.py`): 80/20 split, `LogisticRegression`. Write the following to `EVAL.md`:

- AUC
- Brier score
- reliability table (10 bins)
- **policy comparison** on the held-out set: total profit under EV policy vs ship-all vs call-all vs advance-all. This is the number for the pitch.

**Reasons:** take the 3 largest positive `coef × value` contributions. Map each feature to a fixed Bangla/English sentence, for example `address_score` low → "ঠিকানায় থানা বা বাড়ির নম্বর নেই".

## Decision Engine (EV)

```
EV_ship = (1-p)·M − p·C
EV_call = a·[(1−p_c)·M − p_c·C] − k
EV_adv  = b·[(1−p_a)·M − p_a·(C−d)]
```

- M = order profit (or `seller.default_margin`), C = `return_cost`, k = `call_cost`, d = `advance_amount`.
- a, p_c, b, p_a come from seller settings. If the seller has 20 or more outcomes for that action, use the observed rate instead, blended: `(n·observed + 20·default)/(n+20)`.
- Recommend the highest EV. Set `uncertain = True` if the gap between the top two EVs is below `uncertain_band`.
- Write a unit test using the three example orders from the project document. Expected EVs: A 264/248/202, B 98/147/141, C −38/51/81.
