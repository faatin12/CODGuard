import json
from unittest import mock

from django.contrib.auth import get_user_model
from django.test import SimpleTestCase, TestCase, override_settings

from ai import retell
from core.models import Buyer, CallAttempt, Order, Seller


def analyzed(call_id, outcome, corrected=None):
    return {"event": "call_analyzed", "call": {
        "call_id": call_id, "call_status": "ended", "transcript": "Agent: ... User: ...",
        "call_analysis": {"custom_analysis_data": {"outcome": outcome, "corrected_address": corrected}},
    }}


class ParseEventTests(SimpleTestCase):
    def test_analyzed_outcome(self):
        e = retell.parse_event(analyzed("c1", "wrong_address", "House 3, Road 2, Bogura"))
        self.assertEqual((e.outcome, e.corrected_address, e.status), ("wrong_address", "House 3, Road 2, Bogura",
                                                                       "ended"))

    def test_unknown_outcome_is_unclear(self):
        self.assertEqual(retell.parse_event(analyzed("c1", "maybe")).outcome, "unclear")

    def test_not_connected_is_no_answer(self):
        e = retell.parse_event({"event": "call_ended", "call": {
            "call_id": "c1", "call_status": "not_connected", "disconnection_reason": "dial_no_answer"}})
        self.assertEqual(e.outcome, "no_answer")

    def test_ignores_other_events(self):
        self.assertIsNone(retell.parse_event({"event": "transcript_updated", "call": {"call_id": "c1"}}))


@override_settings(RETELL_API_KEY="key_test")
class WebhookTests(TestCase):
    def setUp(self):
        user = get_user_model().objects.create_user("s1", "s1@example.com", "pw-123456!")
        seller = Seller.objects.create(user=user, shop_name="Shop")
        buyer = Buyer.objects.create(seller=seller, phone_hash="h", phone_enc="e", phone_last3="678")
        self.order = Order.objects.create(seller=seller, buyer=buyer, source="form", price=1200,
                                          status=Order.Status.CALLING)
        self.call = CallAttempt.objects.create(order=self.order, retell_call_id="call_1", mode="web")

    def post(self, payload, signature="v=1,d=bad"):
        return self.client.post("/api/hooks/retell", data=json.dumps(payload), content_type="application/json",
                                HTTP_X_RETELL_SIGNATURE=signature)

    def test_rejects_bad_signature(self):
        resp = self.post(analyzed("call_1", "confirmed"))
        self.assertEqual(resp.status_code, 401)
        self.call.refresh_from_db()
        self.assertIsNone(self.call.outcome)

    def test_accepts_real_sdk_signature_and_rejects_tampering(self):
        from retell.lib.webhook_auth import symmetric

        body = json.dumps(analyzed("call_1", "wrong_address", "বাড়ি ৩, বগুড়া"), ensure_ascii=False)
        signature = symmetric["sign"](body, "key_test")
        send = lambda data: self.client.post("/api/hooks/retell", data=data.encode(),  # noqa: E731
                                             content_type="application/json", HTTP_X_RETELL_SIGNATURE=signature)
        self.assertEqual(send(body.replace("wrong_address", "confirmed")).status_code, 401)
        self.assertEqual(send(body).status_code, 204)
        self.call.refresh_from_db()
        self.assertEqual((self.call.outcome, self.call.corrected_address), ("wrong_address", "বাড়ি ৩, বগুড়া"))

    def test_rejects_missing_signature(self):
        resp = self.client.post("/api/hooks/retell", data="{}", content_type="application/json")
        self.assertEqual(resp.status_code, 401)

    def test_confirmed_call_returns_order_to_seller(self):
        with mock.patch("ai.retell.verify_signature", return_value=True):
            resp = self.post(analyzed("call_1", "confirmed"))
        self.assertEqual(resp.status_code, 204)
        self.call.refresh_from_db()
        self.order.refresh_from_db()
        self.assertEqual(self.call.outcome, "confirmed")
        self.assertEqual(self.order.status, Order.Status.ASSESSED)

    def test_cancelled_call_cancels_order(self):
        with mock.patch("ai.retell.verify_signature", return_value=True):
            self.post(analyzed("call_1", "cancelled"))
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, Order.Status.CANCELLED)

    def test_failed_call_ended_returns_order_to_assessed(self):
        with mock.patch("ai.retell.verify_signature", return_value=True):
            resp = self.post({"event": "call_ended", "call": {
                "call_id": "call_1", "call_status": "error", "disconnection_reason": "error_llm_websocket_open"}})
        self.assertEqual(resp.status_code, 204)
        self.call.refresh_from_db()
        self.order.refresh_from_db()
        self.assertEqual(self.call.status, CallAttempt.Status.FAILED)
        self.assertEqual(self.order.status, Order.Status.ASSESSED)

class SyncTests(TestCase):
    def test_waiting_call_is_filled_from_retell(self):
        from unittest import mock

        from core import services

        user = get_user_model().objects.create_user("s2", "s2@example.com", "pw-123456!")
        seller = Seller.objects.create(user=user, shop_name="Shop")
        order = Order.objects.create(seller=seller, buyer=Buyer.objects.create(seller=seller, phone_hash="h", phone_enc="e"),
                                     price=100, status=Order.Status.CALLING)
        CallAttempt.objects.create(order=order, retell_call_id="c9", mode="web")
        event = retell.parse_event(analyzed("c9", "confirmed"))
        with mock.patch("ai.retell.fetch_event", return_value=event):
            services.sync_call(order)
        order.refresh_from_db()
        self.assertEqual((order.status, order.calls.get().outcome), ("assessed", "confirmed"))
