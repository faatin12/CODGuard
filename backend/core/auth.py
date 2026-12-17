"""Login protection shared by the API and the admin site, and DRF session auth."""

from datetime import timedelta

from django.contrib.admin.forms import AdminAuthenticationForm
from django.contrib.auth.signals import user_logged_in
from django.core.exceptions import PermissionDenied, ValidationError
from django.db.models import F
from django.dispatch import receiver
from django.utils import timezone
from django.utils.crypto import salted_hmac
from rest_framework.authentication import SessionAuthentication

from .models import LoginAttempt

MAX_ATTEMPTS = 5
WINDOW = timedelta(minutes=15)


class SessionAuth(SessionAuthentication):
    """Session auth that answers 401 (not 403) when no one is logged in.

    DRF only sends 401 when the auth class names a WWW-Authenticate scheme.
    The frontend redirects to /login on 401.
    """

    def authenticate_header(self, request):
        return "Session"


def _key(username: str) -> str:
    # Hashed, because people sometimes type their password into the username box.
    return salted_hmac("login-attempt", username.strip().lower()).hexdigest()


def _recent():
    return LoginAttempt.objects.filter(started_at__gt=timezone.now() - WINDOW)


def login_blocked(username: str) -> bool:
    return _recent().filter(key=_key(username), count__gt=MAX_ATTEMPTS).exists()


class LoginLimitBackend:
    """Listed first in AUTHENTICATION_BACKENDS, so every password login passes through it.

    It never logs anyone in. It counts the try before the password is checked, so many
    requests sent at once cannot slip past the limit, and stops the login when over it.
    """

    def authenticate(self, request, username=None, password=None):
        if username is None:
            return None
        LoginAttempt.objects.filter(started_at__lte=timezone.now() - WINDOW).delete()
        attempt, _ = LoginAttempt.objects.get_or_create(key=_key(username))
        LoginAttempt.objects.filter(pk=attempt.pk).update(count=F("count") + 1)
        if login_blocked(username):
            raise PermissionDenied
        return None  # the next backend checks the password

    def get_user(self, user_id):
        return None


@receiver(user_logged_in)
def clear_attempts(sender, request, user, **kwargs):
    LoginAttempt.objects.filter(key=_key(user.get_username())).delete()


class LimitedAdminLoginForm(AdminAuthenticationForm):
    """Says why the login is refused instead of "wrong password" when the account is blocked."""

    def get_invalid_login_error(self):
        if login_blocked(self.cleaned_data.get("username") or ""):
            return ValidationError("Too many wrong passwords. Try again in 15 minutes.", code="blocked")
        return super().get_invalid_login_error()
