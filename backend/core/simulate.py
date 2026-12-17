"""Demo only: turn shipped orders into delivered/returned using the model's own probabilities."""

import random

from .models import Order, Seller
from .services import CONFIRMING_OUTCOMES, record_outcome


def effective_return_probability(order: Order) -> float:
    """Return chance after whatever the seller did: a paid advance or confirmed call lowers it."""
    a = getattr(order, "assessment", None)
    if a is None:
        return 0.2
    rates = a.rates or {}
    if order.advance_payment_id and "p_a" in rates:
        return rates["p_a"]
    last = order.calls.exclude(outcome=None).order_by("-created_at", "-id").first()
    if last and last.outcome in CONFIRMING_OUTCOMES and "p_c" in rates:
        return rates["p_c"]
    return a.p_return


def simulate_outcomes(seller: Seller, rng: random.Random | None = None) -> int:
    rng = rng or random.Random()
    updated = 0
    for order in Order.objects.filter(seller=seller, status=Order.Status.SHIPPED).select_related("assessment"):
        p = effective_return_probability(order)
        record_outcome(order, Order.Status.RETURNED if rng.random() < p else Order.Status.DELIVERED)
        updated += 1
    return updated

