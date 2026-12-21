import re
from pathlib import Path
from unittest import mock

from django.test import SimpleTestCase, override_settings

from ai import address, extract, intent

TEST_CHATS = Path(__file__).resolve().parents[3] / "docs" / "test-chats.md"


def load_chats() -> dict:
    md = TEST_CHATS.read_text(encoding="utf-8")
    return {m[0]: m[1] for m in re.findall(r"### (\w+) — [^\n]*\n\n```\n(.*?)```", md, re.S)}


@override_settings(OPENROUTER_API_KEY="")
class RegexExtractionTests(SimpleTestCase):
    """The regex path alone, as when OpenRouter is down. Cases from docs/test-chats.md."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.chats = load_chats()

    def fields(self, cid):
        return extract.extract(self.chats[cid])

    def test_phones_from_every_chat(self):
        expected = {
            "A1": "01712345678", "A3": "01812345678", "A4": "01722334455", "A8": "01712345678",
            "B1": "01777777700", "B5": "01712345678", "B6": "01911223344", "C6": "01812334455",
            "E1": "01712345678", "E2": "01712998877", "E3": "01712345678", "E4": "01812345678",
        }
        for cid, phone in expected.items():
            self.assertEqual(self.fields(cid)["fields"]["phone"], phone, cid)
        self.assertEqual(self.fields("E3")["other_phones"], ["01987654321"])
        self.assertEqual(self.fields("E4")["other_phones"], ["01912345678"])

    def test_prices(self):
        expected = {"A1": 1200, "A3": 2500, "A4": 850, "A7": 1500, "B2": 1800, "B6": 1450, "E4": 1100}
        for cid, price in expected.items():
            self.assertEqual(self.fields(cid)["fields"]["price"], price, cid)

    def test_address_quality(self):
        for cid in ("A1", "A2", "A3", "A7", "E1"):
            self.assertFalse(self.fields(cid)["address_quality"]["weak"], cid)
        for cid in ("B1", "B3", "B4", "B6"):
            self.assertTrue(self.fields(cid)["address_quality"]["weak"], cid)
        for cid in ("B2", "B5"):  # "address pore dibo" = missing, not an address
            self.assertIn("address", self.fields(cid)["missing"], cid)

    def test_intent_keywords(self):
        for cid in ("C1", "C3", "C4", "C5", "C6"):
            got = intent.classify(self.chats[cid])
            self.assertEqual((got["accepted_price"], got["hesitant"], got["delay"]), (False, True, True), cid)
        got = intent.classify(self.chats["C2"])
        self.assertEqual((got["accepted_price"], got["hesitant"]), (True, False))

    def test_no_chat_gives_no_intent(self):
        self.assertEqual(intent.classify("")["source"], "none")


@override_settings(OPENROUTER_API_KEY="key", OPENROUTER_MODEL="primary", OPENROUTER_FALLBACK_MODEL="")
class LlmPrivacyTests(SimpleTestCase):
    def test_llm_never_sees_a_phone_number(self):
        chat = "Buyer: নাম রিফাত।\nBuyer: ফোন ০১৮১২৩৪৫৬৭৮, আরেকটা 01912-345678।\nBuyer: +880 1712 345678"
        with mock.patch("ai.llm.json_call", return_value=None) as call:
            extract.extract(chat)
            intent.classify(chat)
        self.assertEqual(call.call_count, 2)
        for args in call.call_args_list:
            sent = args.args[1]
            self.assertNotRegex(sent, r"1[3-9]\d{8}")
            self.assertIn("<PHONE>", sent)

    def test_llm_values_override_regex(self):
        reply = {"name": "Rakib Hasan", "address": "House 12, Road 5, Dhanmondi, Dhaka",
                 "product": "panjabi", "price": 1200, "quantity": 1}
        with mock.patch("ai.llm.json_call", return_value=reply):
            out = extract.extract("Buyer: নাম রাকিব হাসান, মোবাইল 01712345678")
        self.assertEqual(out["fields"]["name"], "Rakib Hasan")
        self.assertEqual(out["fields"]["phone"], "01712345678")
        self.assertTrue(out["llm_used"])

    def test_empty_llm_answer_clears_regex_guess(self):
        # The regex takes "দিন" (from the seller's "give name and address") as the address and 1800 as the price.
        chat = "Buyer: ব্যাগটা কত?\nSeller: 1800 টাকা। ঠিকানা দিন\nBuyer: পরে জানাবো"
        reply = {"name": "", "address": "", "product": "bag", "price": None, "quantity": 1}
        with mock.patch("ai.llm.json_call", return_value=reply):
            out = extract.extract(chat)
        self.assertEqual((out["fields"]["address"], out["fields"]["price"]), ("", None))
        self.assertEqual(extract.extract(chat)["fields"]["price"], 1800.0)  # no key: the regex guess stays


class AddressTests(SimpleTestCase):
    def test_area_implies_district(self):
        q = address.score("House 6, Road 11, Banani")
        self.assertEqual((q.district, q.thana), ("Dhaka", "Banani"))

    def test_bangla_suffix_and_empty(self):
        self.assertEqual(address.score("আমি কুমিল্লায় থাকি").district, "Cumilla")
        self.assertEqual(address.score("").score, 0.0)
