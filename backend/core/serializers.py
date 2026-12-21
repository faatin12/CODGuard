from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db.models import Count, OuterRef, Prefetch, Subquery
from django.db.models.functions import Coalesce
from rest_framework import serializers

from decision.ev import risk_level

from .models import Assessment, CallAttempt, Order, Seller

ACTIONS = Assessment.Action.values


# ---------------------------------------------------------------- output


def _prior_count(status: str):
    """Count of the same buyer's other orders with this status."""
    sub = (
        Order.objects.filter(buyer=OuterRef("buyer"), status=status)
        .exclude(pk=OuterRef("pk"))
        .order_by()
        .values("buyer")
        .annotate(c=Count("id"))
        .values("c")[:1]
    )
    return Coalesce(Subquery(sub), 0)


def order_queryset():
    """Everything OrderSerializer needs, in a fixed number of queries."""
    return (
        Order.objects.select_related("buyer", "assessment", "seller")
        .prefetch_related(Prefetch("calls", queryset=CallAttempt.objects.order_by("-created_at", "-id")))
        .annotate(
            prior_delivered=_prior_count(Order.Status.DELIVERED),
            prior_returns=_prior_count(Order.Status.RETURNED),
        )
    )


class OrderSerializer(serializers.ModelSerializer):
    buyer = serializers.SerializerMethodField()
    assessment = serializers.SerializerMethodField()
    final_action = serializers.SerializerMethodField()
    latest_call = serializers.SerializerMethodField()
    call_count = serializers.SerializerMethodField()
    events = serializers.SerializerMethodField()
    profit = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = ["id", "source", "status", "buyer", "product", "quantity", "price", "profit", "address_raw",
                  "district", "thana", "is_control", "final_action", "assessment", "latest_call", "call_count",
                  "events", "advance_payment_id", "created_at"]

    def get_buyer(self, o):
        return {
            "id": o.buyer_id,
            "name": o.buyer.name,
            "phone_masked": o.buyer.phone_masked,
            "prior_delivered": getattr(o, "prior_delivered", 0),
            "prior_returns": getattr(o, "prior_returns", 0),
            "blocked_by_seller": o.buyer.blocked_by_seller,
        }

    def get_profit(self, o):
        return o.profit if o.profit is not None else o.seller.default_margin

    def get_final_action(self, o):
        # The seller's own choice, so it is safe to show on control orders too.
        return getattr(getattr(o, "assessment", None), "final_action", None)

    def get_assessment(self, o):
        # Control orders never show the recommendation: that keeps the pilot comparison valid.
        a = getattr(o, "assessment", None)
        if a is None or o.is_control:
            return None
        return {
            "p_return": a.p_return,
            "risk_level": risk_level(a.p_return),
            "ev": {"ship": a.ev_ship, "call": a.ev_call, "advance": a.ev_adv},
            "recommended": a.recommended,
            "uncertain": a.uncertain,
            "reasons": [{k: r[k] for k in ("code", "bn", "en")} for r in a.reasons],
            "final_action": a.final_action,
            "overridden": a.overridden,
        }

    def get_latest_call(self, o):
        calls = list(o.calls.all())
        if not calls:
            return None
        c = calls[0]
        return {"mode": c.mode, "status": c.status, "outcome": c.outcome, "corrected_address": c.corrected_address}

    def get_call_count(self, o):
        return len(list(o.calls.all()))

    def get_events(self, o):
        # Built from stored fields and timestamps; control orders never reveal recommended/overridden.
        def iso(dt):
            return dt.isoformat() if dt else None

        events = [{"type": "created", "at": iso(o.created_at), "detail": o.source}]
        a = getattr(o, "assessment", None)
        if a is not None and not o.is_control:
            events.append({"type": "assessed", "at": iso(a.assessed_at), "detail": a.recommended})
        if a is not None and a.final_action:
            kind = "overridden" if (a.overridden and not o.is_control) else "decided"
            events.append({"type": kind, "at": iso(a.decided_at), "detail": a.final_action})
        for c in reversed(list(o.calls.all())):
            events.append({"type": "call_started", "at": iso(c.created_at), "detail": c.mode})
            if c.outcome or c.ended_at:
                events.append({"type": "call_ended", "at": iso(c.ended_at), "detail": c.outcome})
        if o.status == Order.Status.AWAITING_ADVANCE or o.advance_payment_id:
            events.append({"type": "advance_requested", "at": None, "detail": None})
        if o.advance_payment_id:
            events.append({"type": "advance_paid", "at": None, "detail": o.advance_payment_id})
        if o.status in {Order.Status.SHIPPED, Order.Status.DELIVERED, Order.Status.RETURNED}:
            events.append({"type": "shipped", "at": None, "detail": None})
        if o.status in {Order.Status.DELIVERED, Order.Status.RETURNED}:
            events.append({"type": "outcome", "at": iso(o.resolved_at), "detail": o.status})
        elif o.status == Order.Status.CANCELLED:
            events.append({"type": "cancelled", "at": iso(o.resolved_at), "detail": None})
        return events


class SellerSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = Seller
        fields = ["shop_name", "default_margin", "return_cost", "call_cost", "advance_amount",
                  "p_confirm_default", "p_return_after_call", "p_pay_advance_default", "p_return_after_adv",
                  "uncertain_band", "control_share", "webhook_token"]
        read_only_fields = ["webhook_token"]
        extra_kwargs = {
            "default_margin": {"min_value": 0},
            "return_cost": {"min_value": 0},
            "call_cost": {"min_value": 0},
            "advance_amount": {"min_value": 0},
            "uncertain_band": {"min_value": 0},
            **{f: {"min_value": 0.0, "max_value": 1.0} for f in
               ("p_confirm_default", "p_return_after_call", "p_pay_advance_default", "p_return_after_adv",
                "control_share")},
        }


# ---------------------------------------------------------------- input


class LoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField()


class RegisterSerializer(serializers.Serializer):
    shop_name = serializers.CharField(max_length=120)  # CharField trims and rejects blank
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        user = get_user_model()(username=attrs["email"].lower(), email=attrs["email"])
        try:
            validate_password(attrs["password"], user)
        except DjangoValidationError as e:
            raise serializers.ValidationError({"password": list(e.messages)})
        return attrs


class ExtractSerializer(serializers.Serializer):
    text = serializers.CharField(max_length=10_000)


class TranscribeSerializer(serializers.Serializer):
    image = serializers.ImageField()  # decoded by Pillow, so a renamed non-image is refused

    def validate_image(self, f):
        if f.size > 4 * 1024 * 1024:
            raise serializers.ValidationError("Image is larger than 4 MB.")
        return f


class OrderInputSerializer(serializers.Serializer):
    """Shared by the form/paste endpoint, CSV rows and the store webhook."""
    name = serializers.CharField(max_length=120, required=False, allow_blank=True, default="")
    phone = serializers.CharField(max_length=40)
    address = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")
    product = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    price = serializers.FloatField(min_value=1, max_value=10_000_000)
    profit = serializers.FloatField(required=False, allow_null=True, default=None)
    quantity = serializers.IntegerField(min_value=1, max_value=1000, required=False, default=1)

    def validate_phone(self, value):
        from .crypto import normalize_phone

        phone = normalize_phone(value)
        if not phone:
            raise serializers.ValidationError("Not a Bangladesh mobile number.")
        return phone


class OrderCreateSerializer(OrderInputSerializer):
    raw_text = serializers.CharField(max_length=10_000, required=False, allow_blank=True, allow_null=True)


class DecisionSerializer(serializers.Serializer):
    action = serializers.ChoiceField(choices=ACTIONS)
    note = serializers.CharField(max_length=300, required=False, allow_blank=True, default="")


class CallSerializer(serializers.Serializer):
    mode = serializers.ChoiceField(choices=CallAttempt.Mode.values)


class ChatSerializer(serializers.Serializer):
    call_id = serializers.CharField(max_length=100, required=False, allow_null=True)
    message = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


class AdvanceSerializer(serializers.Serializer):
    payment_id = serializers.CharField(max_length=100)


class OutcomeSerializer(serializers.Serializer):
    outcome = serializers.ChoiceField(choices=[Order.Status.DELIVERED, Order.Status.RETURNED])


class AddressSerializer(serializers.Serializer):
    address = serializers.CharField(max_length=500)


class FileSerializer(serializers.Serializer):
    file = serializers.FileField()


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_new_password(self, value):
        user = self.context.get("user")
        try:
            validate_password(value, user)
        except DjangoValidationError as e:
            raise serializers.ValidationError(list(e.messages))
        return value


class BlockBuyerSerializer(serializers.Serializer):
    blocked = serializers.BooleanField(default=True)
