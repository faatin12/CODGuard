"""One feature builder for training and serving.

`from_raw` turns a plain dict into the model's feature vector. The synthetic generator calls it
directly; `build(order)` gathers the same raw dict from the database and calls it too.
"""

from math import log

FEATURES = [
    "is_new_buyer",
    "prior_returns",
    "prior_delivered",
    "address_score",
    "is_dhaka",
    "price_log",
    "has_chat",
    "intent_accepted_price",
    "intent_hesitant",
    "intent_delay",
    "hour_night",
]

HISTORY_CAP = 5  # more than 5 past orders adds little; caps outliers


def is_night(hour: int) -> bool:
    return hour >= 23 or hour < 6


def from_raw(raw: dict) -> dict:
    """raw keys: prior_returns, prior_delivered, address_score, district, price, has_chat,
    intent {accepted_price, hesitant, delay}, hour (0–23, Asia/Dhaka)."""
    returns = min(int(raw.get("prior_returns", 0)), HISTORY_CAP)
    delivered = min(int(raw.get("prior_delivered", 0)), HISTORY_CAP)
    intent = raw.get("intent") or {}
    has_chat = bool(raw.get("has_chat"))
    return {
        "is_new_buyer": int(returns + delivered == 0),
        "prior_returns": returns,
        "prior_delivered": delivered,
        "address_score": float(raw.get("address_score", 0.0)),
        "is_dhaka": int(raw.get("district") == "Dhaka"),
        "price_log": round(log(max(float(raw.get("price") or 1), 1.0)), 4),
        "has_chat": int(has_chat),
        "intent_accepted_price": int(has_chat and bool(intent.get("accepted_price"))),
        "intent_hesitant": int(has_chat and bool(intent.get("hesitant"))),
        "intent_delay": int(has_chat and bool(intent.get("delay"))),
        "hour_night": int(is_night(int(raw.get("hour", 12)))),
    }


def vector(features: dict) -> list[float]:
    return [float(features[name]) for name in FEATURES]


def build(order, intent: dict | None = None) -> dict:
    """Features for a saved Order. intent is passed in when already computed (create_order)."""
    from django.utils import timezone

    from ai import intent as intent_mod
    from ai.address import score as address_score
    from core.models import Order

    past = Order.objects.filter(seller=order.seller, buyer=order.buyer).exclude(pk=order.pk)
    if order.created_at:
        past = past.filter(created_at__lt=order.created_at)
    if intent is None:
        intent = intent_mod.classify(order.raw_text)
    created = order.created_at or timezone.now()
    raw = {
        "prior_returns": past.filter(status=Order.Status.RETURNED).count(),
        "prior_delivered": past.filter(status=Order.Status.DELIVERED).count(),
        "address_score": address_score(order.address_raw).score,
        "district": order.district,
        "price": order.price,
        "has_chat": bool(order.raw_text and order.raw_text.strip()),
        "intent": intent,
        "hour": timezone.localtime(created).hour,
    }
    return from_raw(raw)
