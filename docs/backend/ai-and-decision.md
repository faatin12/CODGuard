# AI and Decision — Extraction, Risk Model, EV

## Order Extraction

1. Regex the BD mobile number first: `(?:\+?88)?0?1[3-9]\d{8}`. Normalize it to `01XXXXXXXXX`.
2. Replace the phone in the text with `<PHONE>` **before** any LLM call, so the buyer's number never goes to OpenRouter.
3. Regex the price (`৳`, `tk`, `taka`, Bangla digits ০–৯ → ASCII).
4. Send the masked text to OpenRouter with a JSON schema: `name, address, product, price, quantity`. Use `response_format` json_schema with temperature 0.
   When the LLM answers, its values win for name, address, product, price and quantity, **including empty ones**: "no address yet" or "no agreed price" clears a regex guess that may have picked up the seller's words (e.g. "ঠিকানা দিন"). The phone is always regex-only. Decision: the model reads the whole chat and the regex does not, so a deliberate empty answer is more reliable than a regex hit.
5. If the LLM fails or times out (5 s), return the regex fields only. The seller fills the rest in the form.

### Chat agent (demo stand-in for the call)

`ai/chat.py` asks OpenRouter (same `llm.json_call`, same fallback model) for the next turn of a confirmation chat: JSON `{reply, done, outcome, corrected_address}` with `outcome` in `pending | confirmed | cancelled | wrong_address | unclear`. The prompt gets the order's dynamic variables (shop, product, amount, address; never the phone). Replies are in the buyer's language, Bangla by default. Exact prompt: `SYSTEM` in `ai/chat.py`. Throttled by scope `chat` (300/hour) because each turn costs money.

### Chat screenshots

`POST /api/orders/extract-image` sends the image to the same OpenRouter models with `TRANSCRIBE_SYSTEM` (`ai/prompts.py`) and returns the chat as text. The text then goes through the normal pipeline above, so regex and masking still apply to everything after the transcript.

- **Privacy trade-off:** the phone cannot be masked in a picture, so the image (with any phone in it) goes to OpenRouter. Text paste stays masked. Disclose this in the README AI section.
- **Model choice (cost):** `google/gemma-4-26b-a4b-it` is the cheapest paid vision model on OpenRouter ($0.056/M in, $0.17/M out; roughly $0.0001 per screenshot). It read Bangla, English and Banglish test screenshots correctly (checked on `dataset/chat-images`). Fallback is `google/gemini-2.5-flash-lite` ($0.10/$0.40). One model pair serves both text and vision, so there is nothing else to configure.
- Image calls get `LLM_VISION_TIMEOUT_SECONDS` (30 s), text calls keep 5 s. The endpoint is throttled (`transcribe`, 30/hour) because every call costs money.
- Decision: transcribe first, extract second (two cheap calls) instead of one image-to-JSON call, so the seller can read and fix the transcript and the regex fallback still works.

The response always returns editable fields. The seller confirms them before the order is created.

**Regex fallback** (`ai/extract.py`), checked against every chat in [../test-chats.md](../test-chats.md) by `core/tests/test_extract.py`:

- Phone: Bangla digits converted first, then spaces/dashes/`+88` allowed between digits. All numbers found; the first is the order phone, the rest are returned as `other_phones`.
- Price: the **last** currency-tagged amount (in a haggle the later number is the agreed one); otherwise the last plain 3–6 digit number on a line that is not an address.
- Name: `name:`, `নাম`, `amar nam`, or `Rafi, <PHONE>`. Bangla names stay in Bangla script; the LLM transliterates.
- Address: an `address:`/`ঠিকানা` line, a line starting with `বাসা`/`বাড়ি`/`house`/`flat`, or an "I live ..." / "...থাকি" line. "address pore dibo" counts as missing.
- Quantity and unit price × quantity come only from the LLM.

## Features and Risk Model

Features (one function, `features.build(order)`, used by both train and serve):

| Feature | Source |
|---|---|
| `is_new_buyer` | no prior orders |
| `prior_returns`, `prior_delivered` | buyer's past orders |
| `address_score` 0–1 | `ai/address.py`: district matched, thana matched, house/road number, landmark, length |
| `is_dhaka` | district |
| `price_log` | order |
| `has_chat` | 1 if the order came with a pasted chat |
| `intent_accepted_price`, `intent_hesitant`, `intent_delay` | `ai/intent.py`, 3 yes/no questions to OpenRouter on the chat (0 if no chat) |
| `hour_night` | created 23:00–06:00, Asia/Dhaka |

Past counts are capped at 5. `has_chat` exists so that form/CSV/webhook orders (all intents 0) are not read as "buyer did not accept the price"; it is never shown as a reason.

**Intent fallback.** If OpenRouter is not configured or fails, `ai/intent.py` answers the three questions with our own Bangla/Banglish/English keyword classifier (the fallback promised in the Round 1 document), not all-zeros. "Delay" always forces "accepted" to false.

**Address score** is pure Python against `data/districts.json`. No LLM. District 0.20, area/thana 0.20 (an area implies its district), house/road/flat/block/sector number 0.35, landmark 0.05, detail (word count up to 8) 0.20, vague words ("somewhere", "দিকে", "pore dibo") −0.20. Below 0.5 is "weak"; without a house or road number an address is always weak. Text is NFC-normalized so Bangla letters like য় match in both encodings.

**Synthetic generator** (`ml/generate.py`): produce 20k orders. Each assumption goes into `ASSUMPTIONS.md`, for example "new buyers outside Dhaka with address score < 0.4 return 45% of the time". Use a fixed seed.

**Training** (`ml/train.py`): 80/20 split, `LogisticRegression`. Write the following to `EVAL.md`:

- AUC
- Brier score
- reliability table (10 bins)
- **policy comparison** on the held-out set: total profit under EV policy vs ship-all vs call-all vs advance-all. This is the number for the pitch.

**Reasons** (`decision/reasons.py`): features are standardized, so each contribution is `coef × z`. Take the 3 largest by size, in either direction, and map each to a fixed Bangla/English sentence: an "up" sentence when it raises risk (`address_score` low → "ঠিকানায় থানা বা বাড়ির নম্বর নেই"), a "down" sentence when it lowers risk ("আগে ৪টি পার্সেল গ্রহণ করেছেন"). Using both directions means a safe order also gets reasons. Intent reasons are skipped for orders without a chat. Codes look like `address_score_up`.

## Decision Engine (EV)

```
EV_ship = (1-p)·M − p·C
EV_call = a·[(1−p_c)·M − p_c·C] − k
EV_adv  = b·[(1−p_a)·M − p_a·(C−d)]
```

- M = order profit (or `seller.default_margin`), C = `return_cost`, k = `call_cost`, d = `advance_amount`.
- a, p_c, b, p_a start from seller settings. If the seller has 20 or more outcomes for that rate, use the observed rate instead, blended: `(n·observed + 20·default)/(n+20)`. Then they are risk-adjusted for the order (next section).
- Recommend the highest EV (ties: ship, then call, then advance). Set `uncertain = True` if the gap between the top two EVs is below `uncertain_band`.
- Unit test with the three example orders from the project document. Expected EVs: A 264/248/202, B 98/147/141, C −38/51/81 (C's call is 50.5 exactly; the document rounds up).
- `risk_level`: low below 0.20, medium below 0.45, high from 0.45.

### Risk-adjusted rates

**Decision (17 Dec):** with one fixed set of a, p_c, b, p_a for every order, EV_call and EV_adv do not depend on the order's risk. With the defaults they are always 154 and 140.75, so "advance" could never be recommended and Sample C could not be shown. The project document's table only works because the rates differ per order (A confirms 92%, C 45%).

So the seller's rates are read as the rates for a typical medium-risk order (p = 0.45, Sample B), and shifted for each order in logit space:

```
logit(x) = logit(x_seller) + s_x · (logit(p) − logit(0.45))
s_a = −0.6   s_p_c = +0.6   s_b = −0.4   s_p_a = +0.3
```

Riskier buyers confirm and pay less often, and return more often even after confirming or paying. The slopes were chosen so the defaults reproduce the document's table:

| Sample | p | EV ship / call / advance | Recommended |
|---|---|---|---|
| A | 0.08 | 264 / 247 / 206 | Ship |
| B | 0.45 | 98 / 154 / 141 | Call (uncertain: gap 13 < 15) |
| C | 0.75 | −38 / 78 / 102 | Advance |

The rates used for each order are stored in `Assessment.rates`. The slopes are an assumption until the pilot measures confirm/pay rates by risk band.

### Learned rates

From the seller's own orders (`services.learned_params`, shown on the settings page as `learned`):

| Rate | n counts | Observed = |
|---|---|---|
| a | orders whose decision was *call* and that have a call outcome | share with outcome confirmed or wrong_address |
| p_c | those confirmed orders that are now delivered/returned | share returned |
| b | orders whose decision was *advance* and that are no longer open | share with a payment ID |
| p_a | paid orders now delivered/returned | share returned |

The observed rates average over orders of all risks but are treated as the medium-risk rate before risk adjustment. This is a known simplification.
