"""Order services. Every entry point (paste, form, CSV, store webhook, admin, demo) goes through here."""

import logging
import uuid
import random
from dataclasses import dataclass

from django.conf import settings
from django.db import transaction
from django.db.models import Count, OuterRef, Q, Subquery
from django.utils import timezone

from ai import intent as intent_mod
from ai.address import score as address_score
from decision import ev
from ml import features as features_mod
from ml import model as model_mod

from . import crypto, demo
from .models import Assessment, Buyer, CallAttempt, Order, Seller, new_webhook_token

Action = Assessment.Action
Status = Order.Status
Outcome = CallAttempt.Outcome

OPEN_STATUSES = {Status.ASSESSED, Status.CALLING, Status.AWAITING_ADVANCE}
ACTIVE_STATUSES = {Status.NEW, Status.ASSESSED, Status.CALLING, Status.AWAITING_ADVANCE, Status.SHIPPED}
CONFIRMING_OUTCOMES = {Outcome.CONFIRMED, Outcome.WRONG_ADDRESS}


log = logging.getLogger(__name__)


class ServiceError(Exception):
    """A request that is valid JSON but not allowed in the order's current state."""


# ---------------------------------------------------------------- orders


def upsert_buyer(seller: Seller, phone_raw: str, name: str = "") -> Buyer:
    phone = crypto.normalize_phone(phone_raw)
    if not phone:
        raise ServiceError("invalid_phone")
    buyer, created = Buyer.objects.get_or_create(
        seller=seller,
        phone_hash=crypto.hash_phone(phone),
        defaults={"phone_enc": crypto.encrypt_phone(phone), "phone_last3": phone[-3:], "name": name or ""},
    )
    if not created and name and buyer.name != name:
        buyer.name = name
        buyer.save(update_fields=["name"])
    return buyer


def _pick_control(seller: Seller, phone: str) -> bool:
    if settings.DEMO_MODE and phone in demo.SAMPLE_PHONES:
        return False
    return random.random() < seller.control_share


def create_order(seller: Seller, fields: dict, source: str, raw_text: str | None = None) -> Order:
    """fields: name, phone, address, product, price, profit?, quantity?. Returns the assessed order."""
    phone = crypto.normalize_phone(fields.get("phone", ""))
    if not phone:
        raise ServiceError("invalid_phone")
    # Outside the transaction: the LLM call can take seconds.
    chat_intent = intent_mod.classify(raw_text)
    place = address_score(fields.get("address", ""))

    with transaction.atomic():
        buyer = upsert_buyer(seller, phone, fields.get("name", ""))
        order = Order.objects.create(
            seller=seller,
            buyer=buyer,
            source=source,
            raw_text=raw_text or None,
            product=fields.get("product", "") or "",
            quantity=fields.get("quantity") or 1,
            price=float(fields["price"]),
            profit=fields.get("profit"),
            address_raw=fields.get("address", "") or "",
            district=place.district,
            thana=place.thana,
            is_control=_pick_control(seller, phone),
        )
        assess_order(order, intent=chat_intent)
    return order


def base_rates(seller: Seller) -> ev.Rates:
    """Seller defaults, replaced gradually by observed rates (see learned_params)."""
    learned = learned_params(seller)
    return ev.Rates(
        a=ev.blend(seller.p_confirm_default, learned["a"], learned["n"]["a"]),
        p_c=ev.blend(seller.p_return_after_call, learned["p_c"], learned["n"]["p_c"]),
        b=ev.blend(seller.p_pay_advance_default, learned["b"], learned["n"]["b"]),
        p_a=ev.blend(seller.p_return_after_adv, learned["p_a"], learned["n"]["p_a"]),
    )


def assess_order(order: Order, intent: dict | None = None) -> Assessment:
    """features → p_return → risk-adjusted rates → EV → reasons. Rewrites the Assessment."""
    seller = order.seller
    feats = features_mod.build(order, intent=intent)
    score = model_mod.predict(feats)
    rates = ev.risk_adjusted_rates(score.p_return, base_rates(seller))
    costs = ev.Costs(
        margin=order.profit if order.profit is not None else seller.default_margin,
        return_cost=seller.return_cost,
        call_cost=seller.call_cost,
        advance_amount=seller.advance_amount,
    )
    decision = ev.decide(score.p_return, costs, rates, seller.uncertain_band)

    assessment, _ = Assessment.objects.update_or_create(
        order=order,
        defaults={
            "p_return": score.p_return,
            "features": feats,
            "reasons": score.reasons,
            "rates": rates.as_dict(),
            "ev_ship": decision.ev_ship,
            "ev_call": decision.ev_call,
            "ev_adv": decision.ev_adv,
            "recommended": decision.recommended,
            "uncertain": decision.uncertain,
            "model_version": score.model_version,
        },
    )
    if order.status == Status.NEW:
        order.status = Status.ASSESSED
        order.save(update_fields=["status"])
    return assessment


# ---------------------------------------------------------------- seller actions


def _record_choice(order: Order, action: str, note: str = "") -> None:
    """The first action the seller takes is the decision. Later actions only move the status."""
    a = order.assessment
    if a.final_action:
        return
    a.final_action = action
    a.overridden = (not order.is_control) and action != a.recommended
    a.override_note = (note or "")[:300]
    a.decided_at = timezone.now()
    a.save(update_fields=["final_action", "overridden", "override_note", "decided_at"])


def apply_decision(order: Order, action: str, note: str = "") -> Order:
    if order.status not in OPEN_STATUSES:
        raise ServiceError("order_closed")
    _record_choice(order, action, note)
    order.status = {
        Action.SHIP: Status.SHIPPED,
        Action.CALL: Status.ASSESSED,  # the call itself is started by POST /calls
        Action.ADVANCE: Status.AWAITING_ADVANCE,
    }[action]
    order.save(update_fields=["status"])
    return order


def start_call(order: Order, mode: str) -> tuple[CallAttempt, str | None]:
    from ai import retell

    if order.status not in {Status.ASSESSED, Status.CALLING}:
        raise ServiceError("order_not_callable")
    if mode == CallAttempt.Mode.PHONE and not settings.PHONE_CALLS_ENABLED:
        raise ServiceError("phone_calls_disabled")
    started = retell.start_web_call(order) if mode == CallAttempt.Mode.WEB else retell.start_phone_call(order)
    # Record the decision only once Retell accepted the call.
    _record_choice(order, Action.CALL)
    call = CallAttempt.objects.create(order=order, retell_call_id=started.call_id, mode=mode)
    order.status = Status.CALLING
    order.save(update_fields=["status"])
    return call, started.access_token


def chat_turn(order: Order, call_id: str | None, message: str) -> tuple[CallAttempt, dict]:
    """One step of the text chat that stands in for a Retell call. call_id None starts a new chat."""
    from ai import chat

    if call_id is None:
        if order.status not in {Status.ASSESSED, Status.CALLING}:
            raise ServiceError("order_not_callable")
        call, transcript = None, ""
    else:
        call = order.calls.filter(retell_call_id=call_id, mode=CallAttempt.Mode.CHAT).first()
        if call is None or call.status == CallAttempt.Status.ENDED or not message.strip():
            raise ServiceError("chat_not_found")
        transcript = f"{call.transcript}\nUser: {message.strip()}".strip()
    turn = chat.next_turn(order, transcript)
    if turn is None:
        raise ServiceError("chat_unavailable")  # nothing saved yet, so the seller can retry
    transcript = f"{transcript}\nAgent: {turn['reply']}".strip()
    if call is None:
        _record_choice(order, Action.CALL)
        call = CallAttempt.objects.create(order=order, retell_call_id=f"chat-{uuid.uuid4().hex}",
                                          mode=CallAttempt.Mode.CHAT, status=CallAttempt.Status.ONGOING)
        order.status = Status.CALLING
        order.save(update_fields=["status"])
    if turn["done"]:
        record_call_result(call, status=CallAttempt.Status.ENDED, outcome=turn["outcome"],
                           corrected_address=turn["corrected_address"] or None, transcript=transcript)
    else:
        call.transcript = transcript
        call.save(update_fields=["transcript"])
    return call, turn


def record_call_result(call: CallAttempt, *, status: str | None = None, outcome: str | None = None,
                       corrected_address: str | None = None, transcript: str | None = None,
                       disconnection_reason: str | None = None) -> CallAttempt:
    """Called by the Retell webhook. Moves the order on once the outcome is known."""
    if status:
        call.status = status
        if status in {CallAttempt.Status.ENDED, CallAttempt.Status.FAILED} and not call.ended_at:
            call.ended_at = timezone.now()
    if transcript is not None:
        call.transcript = transcript
    if disconnection_reason:
        call.disconnection_reason = disconnection_reason[:60]
    if corrected_address:
        call.corrected_address = corrected_address
    if outcome:
        call.outcome = outcome
    call.save()

    order = call.order
    if order.status == Status.CALLING and (outcome or status == CallAttempt.Status.FAILED):
        order.status = Status.CANCELLED if outcome == Outcome.CANCELLED else Status.ASSESSED
        if order.status == Status.CANCELLED:
            order.resolved_at = timezone.now()
        order.save(update_fields=["status", "resolved_at"])
    return call


def sync_call(order: Order) -> None:
    """Pull the result of a waiting Retell call straight from Retell, so it works without a public webhook."""
    from ai import retell

    call = order.calls.filter(outcome__isnull=True).exclude(mode=CallAttempt.Mode.CHAT).order_by("-created_at", "-id").first()
    if order.status != Status.CALLING or call is None:
        return
    try:
        e = retell.fetch_event(call.retell_call_id)
    except Exception:  # the order page must still load; the webhook may deliver it later
        log.warning("Retell sync failed for call %s", call.retell_call_id, exc_info=True)
        return
    if e:
        record_call_result(call, status=e.status, outcome=e.outcome, corrected_address=e.corrected_address,
                           transcript=e.transcript, disconnection_reason=e.disconnection_reason)


def record_advance(order: Order, payment_id: str) -> Order:
    if order.status not in OPEN_STATUSES:
        raise ServiceError("order_closed")
    _record_choice(order, Action.ADVANCE)
    order.advance_payment_id = payment_id
    order.status = Status.SHIPPED
    order.save(update_fields=["advance_payment_id", "status"])
    return order


def update_address(order: Order, address: str) -> Order:
    """Accept a corrected address (usually from a call). The order is not re-assessed."""
    if order.status in {Status.DELIVERED, Status.RETURNED, Status.CANCELLED}:
        raise ServiceError("order_closed")
    place = address_score(address)
    order.address_raw, order.district, order.thana = address, place.district, place.thana
    order.save(update_fields=["address_raw", "district", "thana"])
    return order


def find_open_order_by_phone(seller: Seller, phone_raw: str) -> Order | None:
    """Return the newest open order from the same buyer for this seller, or None."""
    phone = crypto.normalize_phone(phone_raw or "")
    if not phone:
        return None
    phone_hash = crypto.hash_phone(phone)
    return (
        Order.objects.filter(seller=seller, buyer__phone_hash=phone_hash, status__in=ACTIVE_STATUSES)
        .order_by("-created_at", "-id")
        .first()
    )


def cancel_order(order: Order) -> Order:
    """Cancel an order that has not been delivered, returned, or already cancelled."""
    if order.status == Status.CANCELLED:
        raise ServiceError("order_cancelled")
    if order.status in {Status.DELIVERED, Status.RETURNED}:
        raise ServiceError("order_closed")
    order.status = Status.CANCELLED
    order.resolved_at = timezone.now()
    order.save(update_fields=["status", "resolved_at"])
    return order


def set_buyer_blocked(buyer: Buyer, blocked: bool) -> Buyer:
    """Seller-side warning flag only. Never auto-blocks or cancels orders."""
    buyer.blocked_by_seller = blocked
    buyer.save(update_fields=["blocked_by_seller"])
    return buyer


def rotate_webhook_token(seller: Seller) -> Seller:
    """Generate a new webhook token, immediately invalidating the previous URL."""
    seller.webhook_token = new_webhook_token()
    seller.save(update_fields=["webhook_token"])
    return seller


def record_outcome(order: Order, outcome: str) -> Order:
    """delivered | returned. Allowed from any open or shipped state; a later call corrects an earlier one."""
    if order.status == Status.CANCELLED:
        raise ServiceError("order_cancelled")
    if outcome not in {Status.DELIVERED, Status.RETURNED}:
        raise ServiceError("invalid_outcome")
    if hasattr(order, "assessment"):
        _record_choice(order, Action.SHIP)
    order.status = outcome
    order.resolved_at = timezone.now()
    order.save(update_fields=["status", "resolved_at"])
    return order


# ---------------------------------------------------------------- learning and reporting


def _rate(hits: int, n: int) -> float | None:
    return hits / n if n else None


def learned_params(seller: Seller) -> dict:
    """Observed a, p_c, b, p_a from this seller's own outcomes (control orders included: same buyers)."""
    orders = Order.objects.filter(seller=seller)
    latest_outcome = Subquery(
        CallAttempt.objects.filter(order=OuterRef("pk"), outcome__isnull=False)
        .order_by("-created_at", "-id").values("outcome")[:1]
    )
    called = orders.filter(assessment__final_action=Action.CALL).annotate(call_outcome=latest_outcome) \
        .exclude(call_outcome=None)
    confirmed = called.filter(call_outcome__in=list(CONFIRMING_OUTCOMES))
    confirmed_done = confirmed.filter(status__in=[Status.DELIVERED, Status.RETURNED])

    asked = orders.filter(assessment__final_action=Action.ADVANCE).exclude(status__in=list(OPEN_STATUSES))
    paid = asked.exclude(advance_payment_id__isnull=True).exclude(advance_payment_id="")
    paid_done = paid.filter(status__in=[Status.DELIVERED, Status.RETURNED])

    n = {"a": called.count(), "p_c": confirmed_done.count(), "b": asked.count(), "p_a": paid_done.count()}
    return {
        "a": _rate(confirmed.count(), n["a"]),
        "p_c": _rate(confirmed_done.filter(status=Status.RETURNED).count(), n["p_c"]),
        "b": _rate(paid.count(), n["b"]),
        "p_a": _rate(paid_done.filter(status=Status.RETURNED).count(), n["p_a"]),
        "n": n,
        "min_n": ev.MIN_N,
    }


def review_only(qs):
    """Orders that need the seller: uncertain and undecided, waiting on a call/advance, or a call
    that ended without a clean confirmation."""
    latest_outcome = Subquery(
        CallAttempt.objects.filter(order=OuterRef("pk")).order_by("-created_at", "-id").values("outcome")[:1]
    )
    return qs.annotate(latest_call_outcome=latest_outcome).filter(
        Q(is_control=False, status=Status.ASSESSED, assessment__uncertain=True,
          assessment__final_action__isnull=True)
        | Q(status__in=[Status.CALLING, Status.AWAITING_ADVANCE])
        | Q(status=Status.ASSESSED, latest_call_outcome__in=[Outcome.NO_ANSWER, Outcome.UNCLEAR,
                                                             Outcome.WRONG_ADDRESS])
    )


@dataclass
class _Group:
    delivered: int
    returned: int

    @property
    def resolved(self) -> int:
        return self.delivered + self.returned

    @property
    def rate(self) -> float | None:
        return round(self.returned / self.resolved, 4) if self.resolved else None


MIN_GROUP_FOR_CONTROL_ESTIMATE = 5


def summary(seller: Seller, date_from=None, date_to=None) -> dict:
    qs = Order.objects.filter(seller=seller)
    if date_from:
        qs = qs.filter(created_at__date__gte=date_from)
    if date_to:
        qs = qs.filter(created_at__date__lte=date_to)

    def group(q):
        c = q.aggregate(d=Count("id", filter=Q(status=Status.DELIVERED)),
                        r=Count("id", filter=Q(status=Status.RETURNED)))
        return _Group(c["d"], c["r"])

    all_g, guarded, control = group(qs), group(qs.filter(is_control=False)), group(qs.filter(is_control=True))
    treated = qs.filter(is_control=False)

    # Savings: measured against the control group when both groups have enough outcomes,
    # otherwise the expected gain of the chosen actions over shipping everything.
    if control.resolved >= MIN_GROUP_FOR_CONTROL_ESTIMATE and guarded.resolved >= MIN_GROUP_FOR_CONTROL_ESTIMATE:
        est_saved = (control.rate - guarded.rate) * guarded.resolved * seller.return_cost
        method = "control"
    else:
        est_saved = 0.0
        for a in Assessment.objects.filter(order__in=treated, final_action__isnull=False):
            chosen = {"ship": a.ev_ship, "call": a.ev_call, "advance": a.ev_adv}[a.final_action]
            est_saved += chosen - a.ev_ship
        method = "expected"

    actions = {a: 0 for a in Action.values}
    for row in treated.exclude(assessment__final_action=None).values("assessment__final_action") \
            .annotate(n=Count("id")):
        actions[row["assessment__final_action"]] = row["n"]

    by_district = (
        treated.exclude(district=None).values("district")
        .annotate(total=Count("id"), asked=Count("id", filter=Q(assessment__final_action=Action.ADVANCE)))
        .order_by("-total")
    )
    return {
        "orders": qs.count(),
        "delivered": all_g.delivered,
        "returned": all_g.returned,
        "return_rate": guarded.rate or 0.0,
        "control_return_rate": control.rate,
        "est_saved": round(est_saved, 2),
        "est_saved_method": method,
        "actions": actions,
        "overrides": treated.filter(assessment__overridden=True).count(),
        "advance_by_district": [
            {"district": r["district"], "asked": r["asked"], "total": r["total"]} for r in by_district
        ],
    }
