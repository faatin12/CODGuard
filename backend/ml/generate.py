"""Synthetic order generator. Every number here is an assumption, listed in ASSUMPTIONS.md.

Each row has the raw inputs, the features (via features.from_raw), the TRUE return probability
and a sampled outcome. The model only sees features and outcome; the true probability is kept
for the policy comparison in EVAL.md.
"""

from math import exp, log

import numpy as np

from .features import from_raw

SEED = 42
N_ORDERS = 20_000

# True return model (logit scale). See ASSUMPTIONS.md for the meaning of each term.
TRUE_COEF = {
    "base": -1.2,
    "is_new_buyer": 0.45,
    "prior_returns": 1.2,
    "prior_delivered": -0.2,
    "address_centered": -2.0,  # × (address_score − 0.6)
    "outside_dhaka": 0.4,
    "price_centered": 0.3,  # × (log(price) − log(1200))
    "accepted_price": -0.5,
    "hesitant": 0.6,
    "delay": 0.9,
    "night": 0.35,
    "hidden_sd": 0.5,  # unobserved buyer/parcel factors
}


def _sigmoid(z: float) -> float:
    return 1 / (1 + exp(-z))


def true_logit(raw: dict, hidden: float = 0.0) -> float:
    c = TRUE_COEF
    intent = raw["intent"] if raw["has_chat"] else {}
    returns = min(raw["prior_returns"], 5)
    delivered = min(raw["prior_delivered"], 5)
    return (
        c["base"]
        + c["is_new_buyer"] * (returns + delivered == 0)
        + c["prior_returns"] * returns
        + c["prior_delivered"] * delivered
        + c["address_centered"] * (raw["address_score"] - 0.6)
        + c["outside_dhaka"] * (raw["district"] != "Dhaka")
        + c["price_centered"] * (log(raw["price"]) - log(1200))
        + c["accepted_price"] * bool(intent.get("accepted_price"))
        + c["hesitant"] * bool(intent.get("hesitant"))
        + c["delay"] * bool(intent.get("delay"))
        + c["night"] * (raw["hour"] >= 23 or raw["hour"] < 6)
        + hidden
    )


def sample_raw(rng: np.random.Generator) -> dict:
    in_dhaka = rng.random() < 0.40
    is_new = rng.random() < 0.55
    if is_new:
        returns = delivered = 0
    else:
        risky_buyer = rng.random() < 0.20
        returns = int(rng.poisson(1.5 if risky_buyer else 0.15))
        delivered = int(rng.poisson(1.0 if risky_buyer else 2.5))
        if returns + delivered == 0:
            delivered = 1
    address = float(rng.beta(5, 2) if in_dhaka else rng.beta(3, 3))
    price = float(np.clip(rng.lognormal(log(1200), 0.6), 200, 15_000))
    has_chat = rng.random() < 0.70
    hesitant = has_chat and rng.random() < 0.20
    delay = has_chat and rng.random() < (0.30 if hesitant else 0.06)
    accepted = has_chat and not delay and rng.random() < (0.45 if hesitant else 0.85)
    night = rng.random() < 0.12
    hour = int(rng.choice([23, 0, 1, 2, 3, 4, 5])) if night else int(rng.integers(6, 23))
    return {
        "prior_returns": returns,
        "prior_delivered": delivered,
        "address_score": round(address, 3),
        "district": "Dhaka" if in_dhaka else "Other",
        "price": round(price),
        "has_chat": has_chat,
        "intent": {"accepted_price": accepted, "hesitant": hesitant, "delay": delay},
        "hour": hour,
    }


def generate(n: int = N_ORDERS, seed: int = SEED) -> list[dict]:
    rng = np.random.default_rng(seed)
    rows = []
    for _ in range(n):
        raw = sample_raw(rng)
        p_true = _sigmoid(true_logit(raw, rng.normal(0, TRUE_COEF["hidden_sd"])))
        rows.append({
            "raw": raw,
            "features": from_raw(raw),
            "p_true": p_true,
            "returned": int(rng.random() < p_true),
        })
    return rows
