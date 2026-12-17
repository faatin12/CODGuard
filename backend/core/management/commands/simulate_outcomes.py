from django.core.management.base import BaseCommand, CommandError

from core.models import Seller
from core.simulate import simulate_outcomes


class Command(BaseCommand):
    help = "Mark shipped orders delivered/returned using each order's return probability (demo only)."

    def add_arguments(self, parser):
        parser.add_argument("--email", help="Only this seller's orders (default: all sellers).")

    def handle(self, *args, email=None, **opts):
        sellers = Seller.objects.all()
        if email:
            sellers = sellers.filter(user__email__iexact=email)
            if not sellers.exists():
                raise CommandError(f"No seller with email {email}")
        total = sum(simulate_outcomes(seller) for seller in sellers)
        self.stdout.write(self.style.SUCCESS(f"Updated {total} orders."))
