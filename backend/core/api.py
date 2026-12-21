"""DRF views for the API contract in docs/integration/api-contract.md."""

import base64
import csv
import io
import json
import logging

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, login, logout, update_session_auth_hash
from django.db import IntegrityError, transaction
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.utils.dateparse import parse_date
from django.views.decorators.csrf import csrf_exempt, csrf_protect, ensure_csrf_cookie
from rest_framework import status
from rest_framework.exceptions import NotFound, PermissionDenied, Throttled
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from ai import extract as extract_mod, llm, prompts
from ai import retell

from . import demo, services
from . import serializers as s
from .auth import login_blocked
from .models import Buyer, CallAttempt, Order, Seller
from .simulate import simulate_outcomes

log = logging.getLogger(__name__)

MAX_CSV_ROWS = 500


def _error(code: str, http=status.HTTP_409_CONFLICT, **extra) -> Response:
    return Response({"error": code, **extra}, status=http)


def _user_payload(user) -> dict:
    seller = getattr(user, "seller", None)
    if seller is None and (user.is_staff or user.is_superuser):
        seller, _ = Seller.objects.get_or_create(
            user=user,
            defaults={"shop_name": "CODGuard Admin"},
        )
    return {
        "user": {"id": user.pk, "email": user.email},
        "seller": {"id": seller.pk, "shop_name": seller.shop_name} if seller else None,
    }


# ---------------------------------------------------------------- base


class SellerView(APIView):
    """Every seller-facing view starts from request.user.seller. No other way to reach orders."""

    def get_seller(self) -> Seller:
        seller = getattr(self.request.user, "seller", None)
        if seller is None:
            if self.request.user.is_staff or self.request.user.is_superuser:
                seller, _ = Seller.objects.get_or_create(
                    user=self.request.user,
                    defaults={"shop_name": "CODGuard Admin"},
                )
            else:
                raise PermissionDenied("This account has no seller profile.")
        return seller

    def orders(self):
        return s.order_queryset().filter(seller=self.get_seller())

    def get_order(self, pk) -> Order:
        return get_object_or_404(self.orders(), pk=pk)

    def order_response(self, order: Order, http=status.HTTP_200_OK) -> Response:
        fresh = self.get_order(order.pk)
        return Response(s.OrderSerializer(fresh).data, status=http)


# ---------------------------------------------------------------- auth


@method_decorator(ensure_csrf_cookie, name="get")
class CsrfView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response(status=status.HTTP_204_NO_CONTENT)


class OrdersPagination(PageNumberPagination):
    page_size_query_param = "page_size"  # ?page_size=25; the list screen lets the seller pick
    max_page_size = 100


@method_decorator(csrf_protect, name="post")
class LoginView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        data = s.LoginSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        email, password = data.validated_data["email"], data.validated_data["password"]
        account = get_user_model().objects.filter(email__iexact=email).first()
        # An unknown email goes through the same steps, so the answer never reveals which emails exist.
        username = account.get_username() if account else email
        user = authenticate(request, username=username, password=password)
        if user is None:
            if login_blocked(username):
                return _error("too_many_attempts", status.HTTP_429_TOO_MANY_REQUESTS)
            return _error("invalid_credentials", status.HTTP_400_BAD_REQUEST)
        login(request, user)
        return Response(_user_payload(user))


@method_decorator(csrf_protect, name="post")
class RegisterView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register"  # 5/hour per client IP
    # shortcut: the default cache is per-process LocMemCache, so the limit is per worker; configure a shared cache to make it global.

    def handle_exception(self, exc):
        if isinstance(exc, Throttled):
            resp = _error("too_many_attempts", status.HTTP_429_TOO_MANY_REQUESTS)
            if exc.wait:
                resp["Retry-After"] = str(int(exc.wait))
            return resp
        return super().handle_exception(exc)

    def post(self, request):
        if not settings.REGISTRATION_ENABLED:
            raise NotFound
        data = s.RegisterSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        d = data.validated_data
        email = d["email"].strip()
        User = get_user_model()
        if User.objects.filter(email__iexact=email).exists() or User.objects.filter(username__iexact=email).exists():
            return _error("email_taken", status.HTTP_400_BAD_REQUEST)
        try:
            with transaction.atomic():
                user = User.objects.create_user(username=email.lower(), email=email, password=d["password"])
                Seller.objects.create(user=user, shop_name=d["shop_name"])
        except IntegrityError:  # lost a race with another signup of the same email
            return _error("email_taken", status.HTTP_400_BAD_REQUEST)
        login(request, user, backend="django.contrib.auth.backends.ModelBackend")
        return Response(_user_payload(user), status=status.HTTP_201_CREATED)


@method_decorator(csrf_protect, name="post")
class DemoLoginView(APIView):
    """Opens the demo account without a password, so no password ships in the frontend."""

    permission_classes = [AllowAny]

    def post(self, request):
        if not settings.DEMO_MODE:
            raise NotFound
        user = get_object_or_404(get_user_model(), username=demo.DEMO_USERNAME, is_active=True,
                                 is_staff=False, is_superuser=False)
        login(request, user, backend="django.contrib.auth.backends.ModelBackend")
        return Response(_user_payload(user))


class LogoutView(APIView):
    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    def get(self, request):
        return Response({
            **_user_payload(request.user),
            "demo_mode": settings.DEMO_MODE,
            "phone_calls_enabled": settings.PHONE_CALLS_ENABLED,
        })


class PasswordChangeView(APIView):
    def post(self, request):
        data = s.PasswordChangeSerializer(data=request.data, context={"user": request.user})
        data.is_valid(raise_exception=True)
        if not request.user.check_password(data.validated_data["current_password"]):
            return _error("invalid_credentials", status.HTTP_400_BAD_REQUEST)
        request.user.set_password(data.validated_data["new_password"])
        request.user.save(update_fields=["password"])
        update_session_auth_hash(request, request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------- seller settings


class SettingsView(SellerView):
    def _payload(self, seller):
        learned = services.learned_params(seller)
        return {**s.SellerSettingsSerializer(seller).data, "learned": learned}

    def get(self, request):
        return Response(self._payload(self.get_seller()))

    def patch(self, request):
        seller = self.get_seller()
        ser = s.SellerSettingsSerializer(seller, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(self._payload(seller))


class RotateWebhookView(SellerView):
    def post(self, request):
        seller = services.rotate_webhook_token(self.get_seller())
        return Response({"webhook_token": seller.webhook_token})


# ---------------------------------------------------------------- buyers


class BlockBuyerView(SellerView):
    def post(self, request, pk):
        buyer = get_object_or_404(Buyer, pk=pk, seller=self.get_seller())
        data = s.BlockBuyerSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        services.set_buyer_blocked(buyer, data.validated_data["blocked"])
        return Response({"id": buyer.pk, "blocked_by_seller": buyer.blocked_by_seller})


# ---------------------------------------------------------------- orders


class DuplicateCheckView(SellerView):
    def get(self, request):
        phone = request.query_params.get("phone", "")
        dup = services.find_open_order_by_phone(self.get_seller(), phone)
        return Response({
            "duplicate_of": (
                {"id": dup.pk, "status": dup.status, "created_at": dup.created_at.isoformat()} if dup else None
            )
        })


class ExtractView(SellerView):
    def post(self, request):
        data = s.ExtractSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        result = extract_mod.extract(data.validated_data["text"])
        dup = services.find_open_order_by_phone(self.get_seller(), result["fields"].get("phone", ""))
        result["duplicate_of"] = (
            {"id": dup.pk, "status": dup.status, "created_at": dup.created_at.isoformat()} if dup else None
        )
        return Response(result)


class TranscribeView(SellerView):
    parser_classes = [MultiPartParser, FormParser]
    throttle_classes = [ScopedRateThrottle]  # each call costs money
    throttle_scope = "transcribe"

    def post(self, request):
        if not llm.enabled():
            return _error("ai_not_configured", status.HTTP_503_SERVICE_UNAVAILABLE)
        data = s.TranscribeSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        f = data.validated_data["image"]
        raw = base64.b64encode(f.read()).decode()
        text = llm.vision_text(prompts.TRANSCRIBE_SYSTEM, f"data:{f.content_type};base64,{raw}")
        if not text or not text.strip():
            return _error("transcribe_failed", status.HTTP_422_UNPROCESSABLE_ENTITY)
        return Response({"text": text.strip()[:10_000]})


class OrdersView(SellerView):
    def get(self, request):
        qs = self.orders()
        q = request.query_params
        if q.get("status"):
            qs = qs.filter(status=q["status"])
        if q.get("recommended"):
            qs = qs.filter(assessment__recommended=q["recommended"], is_control=False)
        if q.get("review") in {"1", "true"}:
            qs = services.review_only(qs)
        if q.get("overridden") in {"1", "true"}:
            qs = qs.filter(assessment__overridden=True, is_control=False)
        paginator = OrdersPagination()
        page = paginator.paginate_queryset(qs, request, view=self)
        return paginator.get_paginated_response(s.OrderSerializer(page, many=True).data)

    def post(self, request):
        data = s.OrderCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        fields = dict(data.validated_data)
        raw_text = fields.pop("raw_text", None) or None
        order = services.create_order(self.get_seller(), fields, source="paste" if raw_text else "form",
                                      raw_text=raw_text)
        return self.order_response(order, status.HTTP_201_CREATED)


class OrderDetailView(SellerView):
    def get(self, request, pk):
        order = self.get_order(pk)
        services.sync_call(order)
        return Response(s.OrderSerializer(self.get_order(pk)).data)


class _OrderAction(SellerView):
    serializer_class = None

    def post(self, request, pk):
        order = self.get_order(pk)
        data = self.serializer_class(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            result = self.act(order, data.validated_data)
        except services.ServiceError as exc:
            return _error(str(exc))
        return result if isinstance(result, Response) else self.order_response(order)


class DecisionView(_OrderAction):
    serializer_class = s.DecisionSerializer

    def act(self, order, d):
        services.apply_decision(order, d["action"], d.get("note", ""))


class CallView(_OrderAction):
    serializer_class = s.CallSerializer

    def act(self, order, d):
        try:
            call, token = services.start_call(order, d["mode"])
        except retell.RetellNotConfigured:
            return _error("calls_not_configured", status.HTTP_503_SERVICE_UNAVAILABLE)
        except services.ServiceError:
            raise
        except Exception:
            log.exception("Retell call creation failed for order %s", order.pk)
            return _error("call_provider_error", status.HTTP_502_BAD_GATEWAY)
        return Response({"call_id": call.retell_call_id, "access_token": token}, status=status.HTTP_201_CREATED)


class ChatView(_OrderAction):
    serializer_class = s.ChatSerializer
    throttle_classes = [ScopedRateThrottle]  # each turn costs money
    throttle_scope = "chat"

    def act(self, order, d):
        call, turn = services.chat_turn(order, d.get("call_id"), d["message"])
        return Response({"call_id": call.retell_call_id, **turn})


class AdvanceView(_OrderAction):
    serializer_class = s.AdvanceSerializer

    def act(self, order, d):
        services.record_advance(order, d["payment_id"])


class OutcomeView(_OrderAction):
    serializer_class = s.OutcomeSerializer

    def act(self, order, d):
        services.record_outcome(order, d["outcome"])


class AddressView(_OrderAction):
    serializer_class = s.AddressSerializer

    def act(self, order, d):
        services.update_address(order, d["address"])


class CancelView(SellerView):
    def post(self, request, pk):
        order = self.get_order(pk)
        try:
            services.cancel_order(order)
        except services.ServiceError as exc:
            return _error(str(exc))
        return self.order_response(order)


# ---------------------------------------------------------------- CSV


def _read_csv(upload) -> list[dict]:
    text = upload.read().decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    return [{(k or "").strip().lower(): (v or "").strip() for k, v in row.items()} for row in reader]


class OrdersImportView(SellerView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        upload = s.FileSerializer(data=request.data)
        upload.is_valid(raise_exception=True)
        rows = _read_csv(upload.validated_data["file"])
        if len(rows) > MAX_CSV_ROWS:
            return _error("too_many_rows", status.HTTP_400_BAD_REQUEST, max=MAX_CSV_ROWS)
        seller, created, errors = self.get_seller(), 0, []
        for i, row in enumerate(rows, start=2):  # row 1 is the header
            row = {k: v for k, v in row.items() if v != ""}
            data = s.OrderInputSerializer(data=row)
            if not data.is_valid():
                errors.append({"row": i, "msg": json.dumps(data.errors, ensure_ascii=False)})
                continue
            try:
                services.create_order(seller, dict(data.validated_data), source="csv")
                created += 1
            except services.ServiceError as exc:
                errors.append({"row": i, "msg": str(exc)})
        return Response({"created": created, "errors": errors})


class OutcomesImportView(SellerView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        upload = s.FileSerializer(data=request.data)
        upload.is_valid(raise_exception=True)
        rows = _read_csv(upload.validated_data["file"])
        if len(rows) > MAX_CSV_ROWS:
            return _error("too_many_rows", status.HTTP_400_BAD_REQUEST, max=MAX_CSV_ROWS)
        orders, updated, errors = self.orders(), 0, []
        for i, row in enumerate(rows, start=2):
            order = orders.filter(pk=row.get("order_id") or 0).first() if (row.get("order_id") or "").isdigit() \
                else None
            if order is None:
                errors.append({"row": i, "msg": "order_not_found"})
                continue
            if row.get("phone_last3") and row["phone_last3"] != order.buyer.phone_last3:
                errors.append({"row": i, "msg": "phone_mismatch"})
                continue
            try:
                services.record_outcome(order, row.get("outcome", "").lower())
                updated += 1
            except services.ServiceError as exc:
                errors.append({"row": i, "msg": str(exc)})
        return Response({"updated": updated, "errors": errors})


# ---------------------------------------------------------------- reports and demo


class SummaryView(SellerView):
    def get(self, request):
        q = request.query_params
        return Response(services.summary(self.get_seller(), parse_date(q.get("from") or ""),
                                         parse_date(q.get("to") or "")))


class SimulateOutcomesView(SellerView):
    def post(self, request):
        if not settings.DEMO_MODE:
            raise NotFound()
        return Response({"updated": simulate_outcomes(self.get_seller())})


# ---------------------------------------------------------------- webhooks (no session)


class StoreWebhookView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "store_webhook"
    parser_classes = [JSONParser]

    def post(self, request, token):
        seller = Seller.objects.filter(webhook_token=token).first()
        if seller is None:
            raise NotFound()
        data = s.OrderInputSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        order = services.create_order(seller, dict(data.validated_data), source="webhook")
        return Response({"id": order.pk}, status=status.HTTP_201_CREATED)


@csrf_exempt
def retell_webhook(request):
    """Plain Django view: the signature is checked on the exact raw body."""
    if request.method != "POST":
        return HttpResponse(status=405)
    raw = request.body.decode("utf-8")
    if not retell.verify_signature(raw, request.headers.get("x-retell-signature")):
        return HttpResponse(status=401)
    try:
        payload = json.loads(raw)
    except ValueError:
        return HttpResponse(status=400)
    event = retell.parse_event(payload)
    if event is None:
        return HttpResponse(status=204)
    call = CallAttempt.objects.filter(retell_call_id=event.call_id).select_related("order").first()
    if call is None:
        log.warning("Retell webhook for unknown call %s", event.call_id)
        return HttpResponse(status=204)
    services.record_call_result(
        call,
        status=event.status,
        outcome=event.outcome,
        corrected_address=event.corrected_address,
        transcript=event.transcript,
        disconnection_reason=event.disconnection_reason,
    )
    return HttpResponse(status=204)
