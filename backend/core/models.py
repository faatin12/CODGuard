import secrets

from django.conf import settings
from django.db import models
from django.utils import timezone


def new_webhook_token() -> str:
    return secrets.token_urlsafe(24)


class Seller(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="seller")
    shop_name = models.CharField(max_length=120)

    # Money (৳). Symbols match the EV formulas in docs/backend/ai-and-decision.md.
    default_margin = models.FloatField(default=300, help_text="M when the order has no profit")
    return_cost = models.FloatField(default=150, help_text="C")
    call_cost = models.FloatField(default=3.5, help_text="k")
    advance_amount = models.FloatField(default=80, help_text="d")

    # Defaults for a typical medium-risk order (p = 0.45).
    p_confirm_default = models.FloatField(default=0.75, help_text="a")
    p_return_after_call = models.FloatField(default=0.20, help_text="p_c")
    p_pay_advance_default = models.FloatField(default=0.50, help_text="b")
    p_return_after_adv = models.FloatField(default=0.05, help_text="p_a")

    uncertain_band = models.FloatField(default=15, help_text="৳ gap between the top two EVs")
    control_share = models.FloatField(default=0.20)
    webhook_token = models.CharField(max_length=64, unique=True, default=new_webhook_token)

    def __str__(self):
        return self.shop_name


class Buyer(models.Model):
    seller = models.ForeignKey(Seller, on_delete=models.CASCADE, related_name="buyers")
    phone_hash = models.CharField(max_length=64)
    phone_enc = models.TextField()
    phone_last3 = models.CharField(max_length=3)
    name = models.CharField(max_length=120, blank=True)
    blocked_by_seller = models.BooleanField(default=False, help_text="Seller-side warning flag only; never blocks orders.")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["seller", "phone_hash"], name="uniq_buyer_per_seller")]

    @property
    def phone_masked(self) -> str:
        return f"01X****{self.phone_last3}"

    def __str__(self):
        return f"{self.name or 'Buyer'} ({self.phone_masked})"


class Order(models.Model):
    class Source(models.TextChoices):
        PASTE = "paste"
        FORM = "form"
        CSV = "csv"
        WEBHOOK = "webhook"

    class Status(models.TextChoices):
        NEW = "new"
        ASSESSED = "assessed"
        CALLING = "calling"
        AWAITING_ADVANCE = "awaiting_advance"
        SHIPPED = "shipped"
        DELIVERED = "delivered"
        RETURNED = "returned"
        CANCELLED = "cancelled"

    seller = models.ForeignKey(Seller, on_delete=models.CASCADE, related_name="orders")
    buyer = models.ForeignKey(Buyer, on_delete=models.PROTECT, related_name="orders")
    source = models.CharField(max_length=10, choices=Source.choices)
    raw_text = models.TextField(null=True, blank=True)
    product = models.CharField(max_length=200, blank=True)
    quantity = models.PositiveIntegerField(default=1)
    price = models.FloatField()
    profit = models.FloatField(null=True, blank=True)
    address_raw = models.TextField(blank=True)
    district = models.CharField(max_length=60, null=True, blank=True)
    thana = models.CharField(max_length=60, null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.NEW)
    is_control = models.BooleanField(default=False)
    advance_payment_id = models.CharField(max_length=100, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["seller", "status"])]

    def __str__(self):
        return f"Order #{self.pk} ({self.status})"


class Assessment(models.Model):
    class Action(models.TextChoices):
        SHIP = "ship"
        CALL = "call"
        ADVANCE = "advance"

    order = models.OneToOneField(Order, on_delete=models.CASCADE, related_name="assessment")
    p_return = models.FloatField()
    features = models.JSONField(default=dict)
    reasons = models.JSONField(default=list)
    rates = models.JSONField(default=dict, help_text="a, p_c, b, p_a used for this order")
    ev_ship = models.FloatField()
    ev_call = models.FloatField()
    ev_adv = models.FloatField()
    recommended = models.CharField(max_length=10, choices=Action.choices)
    uncertain = models.BooleanField(default=False)
    model_version = models.CharField(max_length=40)
    final_action = models.CharField(max_length=10, choices=Action.choices, null=True, blank=True)
    overridden = models.BooleanField(default=False)
    override_note = models.CharField(max_length=300, blank=True)
    assessed_at = models.DateTimeField(auto_now=True)
    decided_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"Assessment for order #{self.order_id}"


class CallAttempt(models.Model):
    class Mode(models.TextChoices):
        WEB = "web"
        PHONE = "phone"
        CHAT = "chat"  # text stand-in for a call, played by OpenRouter

    class Status(models.TextChoices):
        CREATED = "created"
        ONGOING = "ongoing"
        ENDED = "ended"
        FAILED = "failed"

    class Outcome(models.TextChoices):
        CONFIRMED = "confirmed"
        CANCELLED = "cancelled"
        WRONG_ADDRESS = "wrong_address"
        NO_ANSWER = "no_answer"
        UNCLEAR = "unclear"

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="calls")
    retell_call_id = models.CharField(max_length=100, unique=True)
    mode = models.CharField(max_length=10, choices=Mode.choices)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.CREATED)
    outcome = models.CharField(max_length=20, choices=Outcome.choices, null=True, blank=True)
    corrected_address = models.TextField(null=True, blank=True)
    transcript = models.TextField(blank=True)
    disconnection_reason = models.CharField(max_length=60, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    ended_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"{self.mode} call {self.retell_call_id}"


class LoginAttempt(models.Model):
    """Password tries per account in the current window (see core/auth.py). Cleared by a correct login."""

    key = models.CharField(max_length=64, unique=True)  # keyed hash of the username
    count = models.PositiveIntegerField(default=0)
    started_at = models.DateTimeField(default=timezone.now, db_index=True)
