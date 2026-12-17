from django.test import SimpleTestCase, override_settings

from core import crypto


@override_settings(PHONE_ENC_KEY="", PHONE_HASH_KEY="test-hash-key", DEBUG=True)
class PhoneTests(SimpleTestCase):
    def test_normalize_formats(self):
        cases = {
            "01712345678": "01712345678",
            "01812-345678": "01812345678",
            "+880 1712 345678": "01712345678",
            "+88 1712-998877": "01712998877",
            "017  123  45678": "01712345678",
            "০১৭২২৩৩৪৪৫৫": "01722334455",
            "8801911223344": "01911223344",
        }
        for raw, want in cases.items():
            self.assertEqual(crypto.normalize_phone(raw), want, raw)

    def test_rejects_non_mobile(self):
        for raw in ("0171234567", "01212345678", "hello", "", "021234567890"):
            self.assertIsNone(crypto.normalize_phone(raw), raw)

    def test_mask_shows_last_three_only(self):
        self.assertEqual(crypto.mask_phone("01712345678"), "01X****678")

    def test_encrypt_round_trip_and_stable_hash(self):
        token = crypto.encrypt_phone("01712345678")
        self.assertNotIn("01712345678", token)
        self.assertEqual(crypto.decrypt_phone(token), "01712345678")
        self.assertEqual(crypto.hash_phone("01712345678"), crypto.hash_phone("01712345678"))
        self.assertNotEqual(crypto.hash_phone("01712345678"), crypto.hash_phone("01712345679"))
