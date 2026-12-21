import io
import json

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import Client, TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from core import demo, services
from core.auth import MAX_ATTEMPTS, WINDOW
from core.models import Assessment, CallAttempt, LoginAttempt, Order, Seller


def make_seller(email, control_share=0.0) -> Seller:
    user = get_user_model().objects.create_user(email.split("@")[0], email, "pw-123456!")
    return Seller.objects.create(user=user, shop_name=f"Shop {email}", control_share=control_share)


def dataset_png() -> bytes:
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (4, 4)).save(buf, "PNG")
    return buf.getvalue()


ORDER = {"name": "Rakib", "phone": "01712345678", "address": "House 12, Road 5, Dhanmondi, Dhaka",
         "product": "panjabi", "price": 1200}


@override_settings(OPENROUTER_API_KEY="", DEMO_MODE=True)
class ApiTestCase(TestCase):
    def setUp(self):
        cache.clear()  # throttle counters live in the cache
        self.seller = make_seller("a@example.com")
        self.client = APIClient()
        self.client.force_authenticate(self.seller.user)

    def create(self, **overrides):
        resp = self.client.post("/api/orders", {**ORDER, **overrides}, format="json")
        self.assertEqual(resp.status_code, 201, resp.content)
        return resp.json()


class AuthTests(ApiTestCase):
    def test_unauthenticated_gets_401(self):
        self.assertEqual(APIClient().get("/api/orders").status_code, 401)

    def test_login_by_email_with_csrf(self):
        client = APIClient(enforce_csrf_checks=True)
        client.get("/api/auth/csrf")
        token = client.cookies["csrftoken"].value
        resp = client.post("/api/auth/login", {"email": "A@example.com", "password": "pw-123456!"},
                           format="json", HTTP_X_CSRFTOKEN=token)
        self.assertEqual(resp.status_code, 200, resp.content)
        self.assertEqual(resp.json()["seller"]["shop_name"], "Shop a@example.com")
        me = client.get("/api/auth/me").json()
        self.assertTrue(me["demo_mode"])

    def register(self, **over):
        body = {"shop_name": "  New Shop ", "email": "New@Example.com", "password": "s0me-Strong-pw!", **over}
        return APIClient().post("/api/auth/register", body, format="json")

    def test_register_creates_seller_and_logs_in(self):
        client = APIClient(enforce_csrf_checks=True)
        client.get("/api/auth/csrf")
        resp = client.post("/api/auth/register",
                           {"shop_name": " New Shop ", "email": "New@Example.com", "password": "s0me-Strong-pw!"},
                           format="json", HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value)
        self.assertEqual(resp.status_code, 201, resp.content)
        self.assertEqual(resp.json()["seller"]["shop_name"], "New Shop")
        user = get_user_model().objects.get(username="new@example.com")
        self.assertTrue(user.check_password("s0me-Strong-pw!"))
        self.assertEqual(user.seller.shop_name, "New Shop")
        self.assertEqual(client.get("/api/auth/me").json()["user"]["email"], "New@example.com")

    def test_register_duplicate_email_any_case(self):
        self.assertEqual(self.register().status_code, 201)
        resp = self.register(email="NEW@example.com")
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(resp.json(), {"error": "email_taken"})

    def test_register_validation(self):
        self.assertIn("password", self.register(password="12345678").json())
        self.assertIn("shop_name", self.register(shop_name="   ").json())
        resp = APIClient().post("/api/auth/register", {"email": "x@example.com", "password": "s0me-Strong-pw!"}, format="json")
        self.assertEqual(resp.status_code, 400)
        self.assertIn("shop_name", resp.json())

    def test_register_is_rate_limited(self):
        for i in range(5):
            self.register(email=f"u{i}@example.com")
        resp = self.register(email="u6@example.com")
        self.assertEqual(resp.status_code, 429)
        self.assertEqual(resp.json(), {"error": "too_many_attempts"})

    @override_settings(REGISTRATION_ENABLED=False)
    def test_register_disabled(self):
        self.assertEqual(self.register().status_code, 404)

    def test_bad_password(self):
        resp = APIClient().post("/api/auth/login", {"email": "a@example.com", "password": "nope"}, format="json")
        self.assertEqual(resp.status_code, 400)

    def try_login(self, password, email="a@example.com"):
        return APIClient().post("/api/auth/login", {"email": email, "password": password}, format="json")

    def test_login_blocked_after_too_many_wrong_passwords(self):
        for _ in range(MAX_ATTEMPTS):
            self.assertEqual(self.try_login("nope").status_code, 400)
        blocked = self.try_login("pw-123456!")  # even the right password waits
        self.assertEqual((blocked.status_code, blocked.json()["error"]), (429, "too_many_attempts"))
        make_seller("b@example.com")
        self.assertEqual(self.try_login("pw-123456!", "b@example.com").status_code, 200)

        LoginAttempt.objects.update(started_at=timezone.now() - WINDOW)
        self.assertEqual(self.try_login("pw-123456!").status_code, 200)

    def test_correct_login_resets_the_count(self):
        for _ in range(3):
            for _ in range(MAX_ATTEMPTS - 1):
                self.try_login("nope")
            self.assertEqual(self.try_login("pw-123456!").status_code, 200)

    def test_unknown_email_answers_like_a_known_one(self):
        codes = [self.try_login("nope", "ghost@example.com").status_code for _ in range(MAX_ATTEMPTS + 1)]
        self.assertEqual(codes, [400] * MAX_ATTEMPTS + [429])

    def test_admin_login_has_the_same_limit(self):
        get_user_model().objects.create_superuser("boss", "", "pw-123456!")
        login = lambda pw: Client().post("/admin/login/", {"username": "boss", "password": pw})
        for _ in range(MAX_ATTEMPTS):
            self.assertContains(login("nope"), "Please enter the correct")
        self.assertContains(login("pw-123456!"), "Too many wrong passwords")
        LoginAttempt.objects.all().delete()
        self.assertEqual(login("pw-123456!").status_code, 302)

    def test_demo_login_needs_demo_mode_and_never_opens_staff(self):
        user = get_user_model().objects.create_user(demo.DEMO_USERNAME, demo.DEMO_EMAIL)
        post = lambda: APIClient().post("/api/auth/demo")
        self.assertEqual(post().status_code, 200)
        with override_settings(DEMO_MODE=False):
            self.assertEqual(post().status_code, 404)
        user.is_staff = True
        user.save()
        self.assertEqual(post().status_code, 404)

    def test_superuser_login_creates_seller_profile(self):
        user = get_user_model().objects.create_superuser(
            "admin",
            "admin@codguard.app",
            "Admin@CODGuard2026!",
        )
        client = APIClient()
        client.get("/api/auth/csrf")
        response = client.post(
            "/api/auth/login",
            {"email": "admin@codguard.app", "password": "Admin@CODGuard2026!"},
            format="json",
            HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value,
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(response.json()["seller"]["shop_name"], "CODGuard Admin")
        self.assertTrue(hasattr(user, "seller"))


class OrderFlowTests(ApiTestCase):
    def test_create_returns_assessment_with_masked_phone(self):
        order = self.create(raw_text="Buyer: ঠিক আছে নিব, 01712345678")
        self.assertEqual(order["source"], "paste")
        self.assertEqual(order["buyer"]["phone_masked"], "01X****678")
        self.assertNotIn("01712345678", json.dumps(order))
        a = order["assessment"]
        self.assertIn(a["recommended"], ("ship", "call", "advance"))
        self.assertEqual(len(a["reasons"]), 3)
        self.assertTrue(all(r["bn"] and r["en"] for r in a["reasons"]))
        self.assertEqual((order["district"], order["thana"]), ("Dhaka", "Dhanmondi"))

    def test_decision_override_and_outcome(self):
        order = self.create()
        rec = order["assessment"]["recommended"]
        other = "advance" if rec != "advance" else "ship"
        resp = self.client.post(f"/api/orders/{order['id']}/decision", {"action": other, "note": "know her"},
                                format="json")
        self.assertTrue(resp.json()["assessment"]["overridden"])
        if other == "advance":
            resp = self.client.post(f"/api/orders/{order['id']}/advance", {"payment_id": "BK123"}, format="json")
            self.assertEqual(resp.json()["status"], "shipped")
        resp = self.client.post(f"/api/orders/{order['id']}/outcome", {"outcome": "returned"}, format="json")
        self.assertEqual(resp.json()["status"], "returned")
        # A closed order cannot take a new decision.
        resp = self.client.post(f"/api/orders/{order['id']}/decision", {"action": "ship"}, format="json")
        self.assertEqual(resp.status_code, 409)

    def test_history_changes_next_assessment(self):
        first = self.create()
        self.client.post(f"/api/orders/{first['id']}/outcome", {"outcome": "returned"}, format="json")
        second = self.create()
        self.assertEqual(second["buyer"]["prior_returns"], 1)
        self.assertGreater(second["assessment"]["p_return"], first["assessment"]["p_return"])

    def test_orders_page_size(self):
        for _ in range(3):
            self.create()
        body = self.client.get("/api/orders?page_size=2").json()
        self.assertEqual((body["count"], len(body["results"])), (3, 2))
        self.assertIsNotNone(body["next"])
        self.assertEqual(len(self.client.get("/api/orders?page_size=1000").json()["results"]), 3)

    def test_control_orders_hide_assessment(self):
        self.seller.control_share = 1.0
        self.seller.save()
        order = self.create()
        self.assertTrue(order["is_control"])
        self.assertIsNone(order["assessment"])
        self.assertTrue(Assessment.objects.filter(order_id=order["id"]).exists())
        self.assertIsNone(order["final_action"])
        resp = self.client.post(f"/api/orders/{order['id']}/decision", {"action": "call"}, format="json")
        self.assertEqual(resp.json()["final_action"], "call")  # the seller's own choice still shows
        self.assertIsNone(resp.json()["assessment"])

    def test_decision_is_allowed_while_a_call_has_no_result(self):
        order = self.create()
        Order.objects.filter(pk=order["id"]).update(status=Order.Status.CALLING)
        resp = self.client.post(f"/api/orders/{order['id']}/decision", {"action": "ship"}, format="json")
        self.assertEqual((resp.status_code, resp.json()["status"]), (200, "shipped"))

    def test_demo_sample_phone_never_control(self):
        self.seller.control_share = 1.0
        self.seller.save()
        self.assertFalse(self.create(phone=demo.SAMPLES["B"]["phone"])["is_control"])

    def test_invalid_phone(self):
        resp = self.client.post("/api/orders", {**ORDER, "phone": "12345"}, format="json")
        self.assertEqual(resp.status_code, 400)

    @override_settings(OPENROUTER_API_KEY="k", OPENROUTER_MODEL="m")
    def test_extract_image_returns_transcript(self):
        from unittest import mock

        png = SimpleUploadedFile("c.png", dataset_png(), content_type="image/png")
        with mock.patch("core.api.llm.vision_text", return_value="Buyer: 1200 tk") as vt:
            resp = self.client.post("/api/orders/extract-image", {"image": png}, format="multipart")
        self.assertEqual(resp.json(), {"text": "Buyer: 1200 tk"})
        self.assertTrue(vt.call_args[0][1].startswith("data:image/png;base64,"))

    @override_settings(OPENROUTER_API_KEY="")
    def test_extract_image_says_when_ai_is_off(self):
        png = SimpleUploadedFile("c.png", dataset_png(), content_type="image/png")
        resp = self.client.post("/api/orders/extract-image", {"image": png}, format="multipart")
        self.assertEqual((resp.status_code, resp.json()["error"]), (503, "ai_not_configured"))

    @override_settings(OPENROUTER_API_KEY="k", OPENROUTER_MODEL="m")
    def test_extract_image_rejects_non_image_and_failed_read(self):
        from unittest import mock

        bad = SimpleUploadedFile("c.png", b"not an image", content_type="image/png")
        self.assertEqual(self.client.post("/api/orders/extract-image", {"image": bad}, format="multipart").status_code, 400)
        png = SimpleUploadedFile("c.png", dataset_png(), content_type="image/png")
        with mock.patch("core.api.llm.vision_text", return_value=None):
            resp = self.client.post("/api/orders/extract-image", {"image": png}, format="multipart")
        self.assertEqual(resp.status_code, 422)
        self.assertEqual(resp.json()["error"], "transcribe_failed")

    def test_extract_endpoint_saves_nothing(self):
        resp = self.client.post("/api/orders/extract", {"text": demo.SAMPLES["C"]["chat"]}, format="json")
        self.assertEqual(resp.json()["fields"]["phone"], demo.SAMPLES["C"]["phone"])
        self.assertEqual(resp.json()["fields"]["price"], 3500)
        self.assertEqual(Order.objects.count(), 0)

    def test_review_filter(self):
        order = self.create()
        Assessment.objects.filter(order_id=order["id"]).update(uncertain=True)
        ids = [o["id"] for o in self.client.get("/api/orders?review=1").json()["results"]]
        self.assertEqual(ids, [order["id"]])
        self.client.post(f"/api/orders/{order['id']}/decision", {"action": "ship"}, format="json")
        self.assertEqual(self.client.get("/api/orders?review=1").json()["count"], 0)

    def test_call_without_retell_config(self):
        order = self.create()
        with override_settings(RETELL_API_KEY=""):
            resp = self.client.post(f"/api/orders/{order['id']}/calls", {"mode": "web"}, format="json")
        self.assertEqual(resp.status_code, 503)

    def test_accept_corrected_address(self):
        order = self.create(address="Bogura, near the bazar")
        resp = self.client.post(f"/api/orders/{order['id']}/address",
                                {"address": "House 3, Satmatha, Bogura"}, format="json")
        self.assertEqual(resp.json()["thana"], "Satmatha")

    def test_cancel_order_and_guards(self):
        order = self.create()
        resp = self.client.post(f"/api/orders/{order['id']}/cancel")
        self.assertEqual((resp.status_code, resp.json()["status"]), (200, "cancelled"))
        self.assertTrue(any(e["type"] == "cancelled" and e["at"] for e in resp.json()["events"]))
        again = self.client.post(f"/api/orders/{order['id']}/cancel")
        self.assertEqual((again.status_code, again.json()["error"]), (409, "order_cancelled"))

        shipped = self.create()
        self.client.post(f"/api/orders/{shipped['id']}/outcome", {"outcome": "delivered"}, format="json")
        closed = self.client.post(f"/api/orders/{shipped['id']}/cancel")
        self.assertEqual((closed.status_code, closed.json()["error"]), (409, "order_closed"))

    def test_fix_outcome_switches_delivered_and_returned(self):
        order = self.create()
        self.client.post(f"/api/orders/{order['id']}/outcome", {"outcome": "delivered"}, format="json")
        fixed = self.client.post(f"/api/orders/{order['id']}/outcome", {"outcome": "returned"}, format="json")
        self.assertEqual((fixed.status_code, fixed.json()["status"]), (200, "returned"))

    def test_call_count_and_events(self):
        order = self.create()
        obj = Order.objects.get(pk=order["id"])
        CallAttempt.objects.create(order=obj, retell_call_id="c1", mode="web", status="ended", outcome="no_answer")
        CallAttempt.objects.create(order=obj, retell_call_id="c2", mode="web", status="ended", outcome="confirmed")
        data = self.client.get(f"/api/orders/{order['id']}").json()
        self.assertEqual(data["call_count"], 2)
        event_types = [e["type"] for e in data["events"]]
        self.assertIn("created", event_types)
        self.assertIn("assessed", event_types)
        self.assertEqual(event_types.count("call_started"), 2)
        self.assertEqual(event_types.count("call_ended"), 2)

    def test_extract_reports_duplicate_open_order_only_for_same_seller(self):
        other = make_seller("other@example.com")
        services.create_order(other, {**ORDER, "phone": demo.SAMPLES["C"]["phone"]}, source="form")
        first = self.client.post("/api/orders/extract", {"text": demo.SAMPLES["C"]["chat"]}, format="json").json()
        self.assertIsNone(first["duplicate_of"])

        created = self.create(phone=demo.SAMPLES["C"]["phone"])
        second = self.client.post("/api/orders/extract", {"text": demo.SAMPLES["C"]["chat"]}, format="json").json()
        self.assertEqual(second["duplicate_of"]["id"], created["id"])
        self.assertEqual(second["duplicate_of"]["status"], "assessed")

        self.client.post(f"/api/orders/{created['id']}/outcome", {"outcome": "delivered"}, format="json")
        third = self.client.post("/api/orders/extract", {"text": demo.SAMPLES["C"]["chat"]}, format="json").json()
        self.assertIsNone(third["duplicate_of"])

    def test_control_order_events_hide_recommendation(self):
        self.seller.control_share = 1.0
        self.seller.save()
        order = self.create()
        self.assertNotIn("assessed", [e["type"] for e in order["events"]])
        decided = self.client.post(f"/api/orders/{order['id']}/decision", {"action": "call"}, format="json").json()
        event_types = [e["type"] for e in decided["events"]]
        self.assertNotIn("assessed", event_types)
        self.assertNotIn("overridden", event_types)
        self.assertIn("decided", event_types)

    def test_overridden_filter(self):
        order = self.create()
        rec = order["assessment"]["recommended"]
        other = "advance" if rec != "advance" else "ship"
        self.client.post(f"/api/orders/{order['id']}/decision", {"action": other}, format="json")
        res = self.client.get("/api/orders?overridden=1").json()
        self.assertEqual([o["id"] for o in res["results"]], [order["id"]])

    def test_duplicate_check_endpoint(self):
        self.assertIsNone(self.client.get("/api/orders/duplicate?phone=01712345678").json()["duplicate_of"])
        created = self.create(phone="01712345678")
        got = self.client.get("/api/orders/duplicate?phone=%2B880%201712-345678").json()["duplicate_of"]
        self.assertEqual(got["id"], created["id"])

    def test_buyer_block_flag_is_seller_scoped_and_non_blocking(self):
        order = self.create()
        buyer_id = order["buyer"]["id"]
        resp = self.client.post(f"/api/buyers/{buyer_id}/block", {"blocked": True}, format="json")
        self.assertEqual((resp.status_code, resp.json()["blocked_by_seller"]), (200, True))
        refreshed = self.client.get(f"/api/orders/{order['id']}").json()
        self.assertTrue(refreshed["buyer"]["blocked_by_seller"])
        # Still allows shipping: the seller always decides.
        self.assertEqual(self.client.post(f"/api/orders/{order['id']}/decision", {"action": "ship"},
                                          format="json").status_code, 200)
        # Other seller cannot toggle this buyer.
        other = make_seller("c@example.com")
        c = APIClient()
        c.force_authenticate(other.user)
        self.assertEqual(c.post(f"/api/buyers/{buyer_id}/block", {"blocked": False}, format="json").status_code, 404)

    def test_rotate_webhook_token(self):
        old = self.seller.webhook_token
        resp = self.client.post("/api/seller/webhook/rotate")
        self.assertEqual(resp.status_code, 200)
        new = resp.json()["webhook_token"]
        self.assertNotEqual(old, new)
        self.assertEqual(APIClient().post(f"/api/hooks/orders/{old}", ORDER, format="json").status_code, 404)
        self.assertEqual(APIClient().post(f"/api/hooks/orders/{new}", ORDER, format="json").status_code, 201)

    def test_change_password_endpoint(self):
        bad = self.client.post("/api/auth/password",
                               {"current_password": "wrong", "new_password": "N3w-Strong-Password!"}, format="json")
        self.assertEqual((bad.status_code, bad.json()["error"]), (400, "invalid_credentials"))
        weak = self.client.post("/api/auth/password",
                                {"current_password": "pw-123456!", "new_password": "123"}, format="json")
        self.assertEqual(weak.status_code, 400)
        self.assertIn("new_password", weak.json())
        ok = self.client.post("/api/auth/password",
                              {"current_password": "pw-123456!", "new_password": "N3w-Strong-Password!"}, format="json")
        self.assertEqual(ok.status_code, 204)
        self.seller.user.refresh_from_db()
        self.assertTrue(self.seller.user.check_password("N3w-Strong-Password!"))


class IsolationTests(ApiTestCase):
    def test_seller_cannot_read_other_sellers_orders(self):
        other = make_seller("b@example.com")
        theirs = services.create_order(other, dict(ORDER), source="form")
        self.assertEqual(self.client.get(f"/api/orders/{theirs.pk}").status_code, 404)
        self.assertEqual(self.client.post(f"/api/orders/{theirs.pk}/outcome", {"outcome": "delivered"},
                                          format="json").status_code, 404)
        self.assertEqual(self.client.get("/api/orders").json()["count"], 0)

    def test_same_phone_is_a_different_buyer_per_seller(self):
        other = make_seller("b@example.com")
        mine = services.create_order(self.seller, dict(ORDER), source="form")
        theirs = services.create_order(other, dict(ORDER), source="form")
        self.assertNotEqual(mine.buyer_id, theirs.buyer_id)


class EntryPointTests(ApiTestCase):
    def test_all_four_sources_produce_an_assessment(self):
        self.create()  # form
        self.create(raw_text="Buyer: nibo")  # paste
        csv_file = SimpleUploadedFile("orders.csv", (
            "name,phone,address,product,price\n"
            "Mim,01912000103,\"Kandirpar, Cumilla\",kurti,950\n"
            "Bad,123,x,y,100\n").encode(), content_type="text/csv")
        resp = self.client.post("/api/orders/import", {"file": csv_file}, format="multipart")
        self.assertEqual(resp.json()["created"], 1)
        self.assertEqual(resp.json()["errors"][0]["row"], 3)
        hook = APIClient().post(f"/api/hooks/orders/{self.seller.webhook_token}", ORDER, format="json")
        self.assertEqual(hook.status_code, 201)
        self.assertEqual(APIClient().post("/api/hooks/orders/wrong-token", ORDER, format="json").status_code, 404)

        sources = set(Order.objects.values_list("source", flat=True))
        self.assertEqual(sources, {"form", "paste", "csv", "webhook"})
        self.assertFalse(Order.objects.filter(assessment__isnull=True).exists())

    def test_outcomes_csv(self):
        order = self.create()
        csv_file = SimpleUploadedFile("out.csv", io.BytesIO(
            f"order_id,outcome,phone_last3\n{order['id']},delivered,678\n999,returned,\n".encode()).read())
        resp = self.client.post("/api/orders/outcomes/import", {"file": csv_file}, format="multipart")
        self.assertEqual(resp.json()["updated"], 1)
        self.assertEqual(resp.json()["errors"], [{"row": 3, "msg": "order_not_found"}])


class ReportTests(ApiTestCase):
    def test_summary_and_simulate(self):
        for _ in range(3):
            o = self.create()
            self.client.post(f"/api/orders/{o['id']}/decision", {"action": "ship"}, format="json")
        resp = self.client.post("/api/demo/simulate-outcomes")
        self.assertEqual(resp.json()["updated"], 3)
        s = self.client.get("/api/reports/summary").json()
        self.assertEqual(s["orders"], 3)
        self.assertEqual(s["delivered"] + s["returned"], 3)
        self.assertEqual(s["actions"]["ship"], 3)

    @override_settings(DEMO_MODE=False)
    def test_simulate_hidden_outside_demo(self):
        self.assertEqual(self.client.post("/api/demo/simulate-outcomes").status_code, 404)

    def test_settings_patch_and_learned(self):
        resp = self.client.patch("/api/seller/settings", {"return_cost": 165, "p_confirm_default": 2},
                                 format="json")
        self.assertEqual(resp.status_code, 400)
        resp = self.client.patch("/api/seller/settings", {"return_cost": 165}, format="json")
        self.assertEqual(resp.json()["return_cost"], 165)
        self.assertEqual(resp.json()["learned"]["n"], {"a": 0, "p_c": 0, "b": 0, "p_a": 0})


@override_settings(OPENROUTER_API_KEY="", DEMO_MODE=True)
class DemoSampleTests(TestCase):
    def test_samples_match_project_document_day_and_night(self):
        call_command("seed_demo", stdout=io.StringIO())
        self.assertEqual(Order.objects.count(), 33)
        expected = {"A": "ship", "B": "call", "C": "advance"}
        for hour in (12, 23):
            when = timezone.localtime().replace(hour=hour, minute=0)
            for key, action in expected.items():
                order = Order.objects.filter(buyer__phone_last3=demo.SAMPLES[key]["phone"][-3:]).latest("id")
                Order.objects.filter(pk=order.pk).update(created_at=when)
                order.refresh_from_db()
                got = services.assess_order(order)
                self.assertEqual(got.recommended, action, f"{key} at {hour}:00, p={got.p_return}")


class ChatTests(ApiTestCase):
    def test_chat_confirms_and_updates_order(self):
        from unittest import mock

        order = self.create()
        url = f"/api/orders/{order['id']}/chat"
        hello = {"reply": "Hi", "done": False, "outcome": None, "corrected_address": ""}
        bye = {"reply": "Thanks", "done": True, "outcome": "wrong_address", "corrected_address": "House 3, Bogura"}
        with mock.patch("ai.chat.next_turn", side_effect=[hello, bye]):
            first = self.client.post(url, {}, format="json").json()
            last = self.client.post(url, {"call_id": first["call_id"], "message": "wrong address"}, format="json").json()
        self.assertTrue(last["done"])
        got = self.client.get(f"/api/orders/{order['id']}").json()
        self.assertEqual(got["latest_call"]["outcome"], "wrong_address")
        self.assertEqual(got["latest_call"]["corrected_address"], "House 3, Bogura")
        self.assertEqual(got["status"], "assessed")

    def test_chat_unavailable_changes_nothing(self):
        order = self.create()
        resp = self.client.post(f"/api/orders/{order['id']}/chat", {}, format="json")
        self.assertEqual(resp.json()["error"], "chat_unavailable")
        self.assertEqual(self.client.get(f"/api/orders/{order['id']}").json()["status"], "assessed")
