"""Create the demo seller, 30 past orders and the 3 sample orders from the project document.

Run again with --reset to wipe the demo seller's orders and start fresh.
"""

import random
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from ai.extract import extract
from core import demo, services
from core.models import Assessment, Buyer, CallAttempt, Order, Seller
from core.simulate import simulate_outcomes

OTHER_BUYERS = [
    ("Sharmin Akter", "01712000101", "বাড়ি ৯, রোড ২, মিরপুর ১০, ঢাকা"),
    ("Tanvir Hasan", "01812000102", "House 14, Road 6, Uttara Sector 4, Dhaka"),
    ("Mim Rahman", "01912000103", "Kandirpar, near the bank, Cumilla"),
    ("Rafiq Uddin", "01612000104", "বাসা ১২, সাতমাথা, বগুড়া"),
    ("Lamia Islam", "01512000105", "Flat 5A, House 3, Road 11, Banani, Dhaka"),
    ("Jahid Hossain", "01312000106", "Zindabazar, Sylhet"),
    ("Nadia Sultana", "01712000107", "house 22, road 1, khilgaon, dhaka"),
    ("Sohel Rana", "01812000108", "rangpur, station road er kache"),
    ("Ayesha Siddika", "01912000109", "বাড়ি ৪, লেন ৩, যাত্রাবাড়ী, ঢাকা"),
    ("Mehedi Hasan", "01612000110", "Agrabad, Chattogram"),
    ("Rupa Khatun", "01512000111", "kushtia sadar"),
]
# Each product only sells at prices a Bangladeshi shop would plausibly ask for it.
PRODUCTS = {
    "three-piece": [1800, 2400, 3200],
    "panjabi": [850, 1200, 1500],
    "saree": [1800, 2400, 3200],
    "lipstick set": [650, 850],
    "kurti": [850, 1200, 1500],
    "handbag": [1500, 2400, 3200],
    "baby dress": [650, 850, 1200],
    "face cream": [650, 850],
}


class Command(BaseCommand):
    help = "Create the demo seller with history and samples A, B, C (needs DEMO_MODE=1 for the live demo)."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Delete the demo seller's orders first.")

    def handle(self, *args, reset=False, **opts):
        rng = random.Random(2026)
        random.seed(2026)  # services pick control orders with the global RNG

        with transaction.atomic():
            seller = self._seller()
            if reset:
                Order.objects.filter(seller=seller).delete()
                Buyer.objects.filter(seller=seller).delete()
            elif Order.objects.filter(seller=seller).exists():
                self.stdout.write("Demo seller already has orders. Use --reset to rebuild.")
                return

            # A fixed hour, so the night-order feature does not depend on when this runs.
            start = timezone.localtime().replace(hour=10, minute=0, second=0, microsecond=0) - timedelta(days=30)
            history = self._history_plan(rng)
            for i, (name, phone, address, outcome_hint) in enumerate(history):
                when = start + timedelta(hours=i * 22, minutes=rng.randint(0, 59))
                self._past_order(seller, rng, name, phone, address, outcome_hint, when)
            simulate_outcomes(seller, rng)

            for key, sample in demo.SAMPLES.items():
                fields = extract(sample["chat"])["fields"]
                fields["product"] = fields["product"] or sample["product"]  # the AI may be off in this environment
                services.create_order(seller, fields, source=Order.Source.PASTE, raw_text=sample["chat"])

        self.stdout.write(self.style.SUCCESS(
            f"Demo ready: {demo.DEMO_EMAIL}, "
            f"{Order.objects.filter(seller=seller).count()} orders."
        ))

    def _seller(self) -> Seller:
        User = get_user_model()
        user, _ = User.objects.get_or_create(username=demo.DEMO_USERNAME, defaults={"email": demo.DEMO_EMAIL})
        user.email = demo.DEMO_EMAIL
        user.set_password(settings.DEMO_PASSWORD)  # None → no password login
        user.save()
        seller, _ = Seller.objects.get_or_create(user=user, defaults={"shop_name": demo.DEMO_SHOP})
        return seller

    def _history_plan(self, rng):
        """30 past orders: buyer A has 5 deliveries, buyer C has 2 returns, 23 others are mixed."""
        a, c = demo.SAMPLES["A"]["phone"], demo.SAMPLES["C"]["phone"]
        plan = [("Farzana Yasmin", a, "বাড়ি ২৭, রোড ৪, ধানমন্ডি, ঢাকা", "delivered")] * 5
        plan += [("Kamrul Islam", c, "Agrabad, Chattogram", "returned")] * 2
        plan += [(*rng.choice(OTHER_BUYERS), None) for _ in range(23)]
        rng.shuffle(plan)
        return plan

    def _past_order(self, seller, rng, name, phone, address, outcome_hint, when):
        product = rng.choice(list(PRODUCTS))
        fields = {"name": name, "phone": phone, "address": address, "product": product,
                  "price": float(rng.choice(PRODUCTS[product]))}
        order = services.create_order(seller, fields, source=rng.choice(["paste", "form", "csv"]))
        Order.objects.filter(pk=order.pk).update(created_at=when)
        order.refresh_from_db()
        services.assess_order(order)  # score it at its past date, not at the current hour
        order.refresh_from_db()

        if outcome_hint:  # fixed history for the sample buyers
            services.apply_decision(order, Assessment.Action.SHIP)
            services.record_outcome(order, outcome_hint)
        else:
            action = Assessment.Action.SHIP if order.is_control else order.assessment.recommended
            self._act(order, action, rng)
        Order.objects.filter(pk=order.pk).update(resolved_at=when + timedelta(days=3))

    def _act(self, order, action, rng):
        """Play out the seller's action the way a real week would have gone."""
        rates = order.assessment.rates
        if action == Assessment.Action.CALL:
            services.apply_decision(order, action)
            confirmed = rng.random() < rates["a"]
            call = CallAttempt.objects.create(order=order, retell_call_id=f"demo-{order.pk}", mode="web",
                                              status="ended")
            order.status = Order.Status.CALLING
            order.save(update_fields=["status"])
            services.record_call_result(call, outcome="confirmed" if confirmed else "cancelled")
            if confirmed:
                services.apply_decision(order, Assessment.Action.SHIP)
        elif action == Assessment.Action.ADVANCE:
            services.apply_decision(order, action)
            if rng.random() < rates["b"]:
                services.record_advance(order, f"BK{rng.randint(10**7, 10**8 - 1)}")
            else:
                order.status = Order.Status.CANCELLED
                order.save(update_fields=["status"])
        else:
            services.apply_decision(order, Assessment.Action.SHIP)
