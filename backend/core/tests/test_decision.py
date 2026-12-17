from django.test import SimpleTestCase

from decision.ev import Costs, Rates, blend, decide, expected_values, risk_adjusted_rates, risk_level

DOC_COSTS = Costs(margin=300, return_cost=150, call_cost=3.5, advance_amount=80)

# Project document table: p, (a, p_c, b, p_a), expected EVs (ship, call, advance), recommendation.
SAMPLES = {
    "A": (0.08, Rates(0.92, 0.06, 0.70, 0.03), (264, 248, 202), "ship"),
    "B": (0.45, Rates(0.75, 0.22, 0.50, 0.05), (98, 147, 141), "call"),
    "C": (0.75, Rates(0.45, 0.40, 0.30, 0.08), (-38, 51, 81), "advance"),
}


class DocumentTableTests(SimpleTestCase):
    def test_ev_numbers_match_project_document(self):
        for name, (p, rates, expected, action) in SAMPLES.items():
            ev = expected_values(p, DOC_COSTS, rates)
            for key, want in zip(("ship", "call", "advance"), expected):
                # The document rounds half up (C's call is 50.5 → 51).
                self.assertLessEqual(abs(ev[key] - want), 0.5 + 1e-9, f"{name} {key}: {ev[key]}")
            self.assertEqual(decide(p, DOC_COSTS, rates, uncertain_band=0).recommended, action, name)


class RiskAdjustedRatesTests(SimpleTestCase):
    DEFAULTS = Rates(a=0.75, p_c=0.20, b=0.50, p_a=0.05)

    def test_defaults_apply_unchanged_at_reference_risk(self):
        self.assertEqual(risk_adjusted_rates(0.45, self.DEFAULTS).as_dict(), self.DEFAULTS.as_dict())

    def test_seller_defaults_reproduce_document_recommendations(self):
        for name, (p, _, _, action) in SAMPLES.items():
            rates = risk_adjusted_rates(p, self.DEFAULTS)
            self.assertEqual(decide(p, DOC_COSTS, rates, 0).recommended, action, name)

    def test_riskier_buyers_confirm_and_pay_less(self):
        low, high = risk_adjusted_rates(0.1, self.DEFAULTS), risk_adjusted_rates(0.8, self.DEFAULTS)
        self.assertGreater(low.a, high.a)
        self.assertGreater(low.b, high.b)
        self.assertLess(low.p_c, high.p_c)
        self.assertLess(low.p_a, high.p_a)


class RuleTests(SimpleTestCase):
    def test_uncertain_when_top_two_are_close(self):
        rates = SAMPLES["B"][1]
        self.assertTrue(decide(0.45, DOC_COSTS, rates, uncertain_band=15).uncertain)  # 147 vs 141
        self.assertFalse(decide(0.45, DOC_COSTS, rates, uncertain_band=5).uncertain)

    def test_blend_needs_twenty_outcomes(self):
        self.assertEqual(blend(0.75, 0.40, 19), 0.75)
        self.assertAlmostEqual(blend(0.75, 0.40, 20), 0.575)
        self.assertEqual(blend(0.75, None, 100), 0.75)

    def test_risk_levels(self):
        self.assertEqual([risk_level(p) for p in (0.1, 0.3, 0.6)], ["low", "medium", "high"])
