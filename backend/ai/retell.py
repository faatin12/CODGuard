"""Retell AI: start web/phone confirmation calls and read webhook events.

Flow and agent setup: docs/integration/README.md#retell. The decrypted phone is used only here.
"""

import logging
from dataclasses import dataclass

from django.conf import settings

from core import crypto

log = logging.getLogger(__name__)

OUTCOMES = {"confirmed", "cancelled", "wrong_address", "no_answer", "unclear"}
# Phone calls that never connected (Retell disconnection_reason values).
NOT_CONNECTED = {"dial_no_answer", "dial_busy", "dial_failed", "voicemail_reached", "invalid_destination",
                 "no_valid_payment", "telephony_provider_permission_denied"}


class RetellNotConfigured(Exception):
    pass


@dataclass
class StartedCall:
    call_id: str
    access_token: str | None = None


def _client():
    if not (settings.RETELL_API_KEY and settings.RETELL_AGENT_ID):
        raise RetellNotConfigured("RETELL_API_KEY and RETELL_AGENT_ID must be set")
    from retell import Retell  # lazy: the app runs without the package

    return Retell(api_key=settings.RETELL_API_KEY)


def dynamic_variables(order) -> dict:
    """Retell dynamic variables are strings. Amount includes the delivery charge already in the price."""
    return {
        "shop_name": order.seller.shop_name,
        "buyer_name": order.buyer.name or "",
        "product": order.product or "",
        "amount": f"{order.price:.0f}",
        "address": order.address_raw or "",
        "order_id": str(order.pk),
    }


def start_web_call(order) -> StartedCall:
    resp = _client().call.create_web_call(
        agent_id=settings.RETELL_AGENT_ID,
        retell_llm_dynamic_variables=dynamic_variables(order),
        metadata={"order_id": order.pk},
    )
    return StartedCall(call_id=resp.call_id, access_token=resp.access_token)


def start_phone_call(order) -> StartedCall:
    if not settings.RETELL_FROM_NUMBER:
        raise RetellNotConfigured("RETELL_FROM_NUMBER must be set for phone calls")
    phone = crypto.decrypt_phone(order.buyer.phone_enc)
    resp = _client().call.create_phone_call(
        from_number=settings.RETELL_FROM_NUMBER,
        to_number="+88" + phone,  # E.164: +8801XXXXXXXXX
        override_agent_id=settings.RETELL_AGENT_ID,
        retell_llm_dynamic_variables=dynamic_variables(order),
        metadata={"order_id": order.pk},
    )
    return StartedCall(call_id=resp.call_id)


def verify_signature(raw_body: str, signature: str | None) -> bool:
    """Check the x-retell-signature header with the SDK's helper. False on any problem."""
    if not (signature and settings.RETELL_API_KEY):
        return False
    try:
        from retell import Retell

        return bool(Retell(api_key=settings.RETELL_API_KEY).verify(
            raw_body, api_key=settings.RETELL_API_KEY, signature=signature
        ))
    except Exception:
        log.warning("Retell signature check failed", exc_info=True)
        return False


@dataclass
class CallEvent:
    event: str
    call_id: str
    status: str | None
    outcome: str | None
    corrected_address: str | None
    transcript: str | None
    disconnection_reason: str | None


def parse_event(payload: dict) -> CallEvent | None:
    """Turn a webhook body into the fields we store. None if it is not a call event we use."""
    event = payload.get("event")
    call = payload.get("call") or {}
    call_id = call.get("call_id")
    if event not in {"call_started", "call_ended", "call_analyzed"} or not call_id:
        return None

    reason = call.get("disconnection_reason")
    status = {"call_started": "ongoing"}.get(event)
    outcome = corrected = None
    if event in {"call_ended", "call_analyzed"}:
        status = "failed" if call.get("call_status") == "error" else "ended"
        if call.get("call_status") == "not_connected" or reason in NOT_CONNECTED:
            outcome = "no_answer"
    if event == "call_analyzed" and outcome is None:
        data = (call.get("call_analysis") or {}).get("custom_analysis_data") or {}
        raw = str(data.get("outcome", "")).strip().lower()
        outcome = raw if raw in OUTCOMES else "unclear"
        corrected = (data.get("corrected_address") or "").strip() or None

    return CallEvent(
        event=event,
        call_id=call_id,
        status=status,
        outcome=outcome,
        corrected_address=corrected,
        transcript=call.get("transcript"),
        disconnection_reason=reason,
    )


def fetch_event(call_id: str) -> CallEvent | None:
    """Ask Retell for the call's current state (when the webhook cannot reach us, e.g. on localhost).

    Same result as the webhook: call_analyzed once the analysis is there, call_ended when only the hang-up is known.
    """
    call = _client().call.retrieve(call_id).model_dump(mode="json")
    if (call.get("call_analysis") or {}).get("custom_analysis_data"):
        event = "call_analyzed"
    elif call.get("call_status") in {"ended", "error", "not_connected"}:
        event = "call_ended"
    else:
        return None
    return parse_event({"event": event, "call": call})
