# Synthetic Data Assumptions

The risk model is trained on orders made by our own generator (`ml/generate.py`, seed 42, 20,000 orders). The model learns these assumptions back. Its scores show that the pipeline works end to end, not how accurate it is on real orders. Real accuracy will be measured in the pilot against the 20% control group (`Order.is_control`).

Every number below is our assumption, not a measurement. Change it in `generate.py` and here together, then run `python -m ml.train`.

## Who orders

| Assumption | Value |
|---|---|
| Orders delivered inside Dhaka | 40% |
| New buyers (no past orders with this seller) | 55% |
| Returning buyers who are "risky" | 20% |
| Past returns per returning buyer | Poisson, mean 1.5 if risky, 0.15 otherwise |
| Past deliveries per returning buyer | Poisson, mean 1.0 if risky, 2.5 otherwise (at least one past order in total) |
| Address quality score | Beta(5, 2) inside Dhaka (mean 0.71), Beta(3, 3) outside (mean 0.50) |
| Order price | Log-normal around ৳1,200 (σ = 0.6), kept between ৳200 and ৳15,000 |
| Orders that come with a pasted chat | 70% (the rest are form, CSV or webhook orders) |
| Chats where the buyer hesitates or bargains | 20% |
| Chats where the buyer delays | 30% of hesitant chats, 6% of others |
| Chats where the buyer clearly accepts the price | 85% (45% if hesitant), never when delaying |
| Orders placed 23:00–06:00 | 12% |

## What makes a parcel come back

The true chance of return is a logistic function of these effects (log-odds units):

| Effect | Change in log-odds |
|---|---|
| Starting point (typical order) | −1.2 |
| New buyer | +0.45 |
| Each past return (up to 5) | +1.2 |
| Each past delivery (up to 5) | −0.2 |
| Address quality, per point above 0.6 | −2.0 × (score − 0.6) |
| Delivery outside Dhaka | +0.4 |
| Price, per doubling above ৳1,200 | +0.3 × ln 2 ≈ +0.21 |
| Buyer accepted the price in chat | −0.5 |
| Buyer hesitated | +0.6 |
| Buyer delayed | +0.9 |
| Ordered late at night | +0.35 |
| Unobserved factors | normal noise, SD 0.5 |

In plain words, for example: a new buyer outside Dhaka with a weak address (0.35) and an ordinary ৳1,200 order, who accepted the price, returns about 41% of the time. A buyer with two past refusals, an average address (0.6) and an accepted price returns about 67% of the time in Dhaka and 75% outside it (before noise).

## Behaviour after a call or an advance request

Used only in the policy comparison in `EVAL.md` and by `simulate_outcomes`:

- The engine's risk-adjusted rates (see `docs/backend/ai-and-decision.md`) are taken as the truth: riskier buyers confirm calls and pay advances less often, and return more often even after confirming or paying.
- Profit on a delivered order is 25% of the price, at least ৳80. Return cost ৳150, call cost ৳3.50, advance ৳80.

## What is deliberately not modelled

- Courier differences, seasons, product categories and repeat fraud rings.
- Buyers who cancel because they were called or asked to pay (the pilot measures this lost profit).
- Any data shared between sellers. Each seller's model input uses only their own history.
