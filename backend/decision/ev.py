"""Expected-earnings decision engine.

    EV_ship = (1-p)·M − p·C
    EV_call = a·[(1−p_c)·M − p_c·C] − k
    EV_adv  = b·[(1−p_a)·M − p_a·(C−d)]

See docs/backend/ai-and-decision.md. Pure Python, no Django imports, so it is easy to test.
"""

from dataclasses import asdict, dataclass
from math import exp, log

# The seller's default rates describe a typical medium-risk order (Sample B in the project document).
REFERENCE_P = 0.45

# How strongly each rate moves with the order's risk, in logit units per logit unit of p.
# Signs: riskier buyers confirm and pay less often, and return more often even after confirming/paying.
# Calibrated so the project document's table (samples A, B, C) is reproduced.
RISK_SLOPES = {"a": -0.6, "p_c": 0.6, "b": -0.4, "p_a": 0.3}

# Learned rates replace defaults gradually: (n·observed + PRIOR_N·default) / (n + PRIOR_N), once n ≥ MIN_N.
PRIOR_N = 20
MIN_N = 20

_EPS = 1e-4


@dataclass(frozen=True)
class Costs:
    margin: float  # M
    return_cost: float  # C
    call_cost: float  # k
    advance_amount: float  # d


@dataclass(frozen=True)
class Rates:
    a: float  # buyer confirms when called
    p_c: float  # return after a confirmed call
    b: float  # buyer pays the advance
    p_a: float  # return after the advance is paid

    def as_dict(self) -> dict:
        return {k: round(v, 4) for k, v in asdict(self).items()}


@dataclass(frozen=True)
class Decision:
    ev_ship: float
    ev_call: float
    ev_adv: float
    recommended: str  # ship | call | advance
    uncertain: bool

    @property
    def ev(self) -> dict:
        return {"ship": self.ev_ship, "call": self.ev_call, "advance": self.ev_adv}


def _logit(x: float) -> float:
    x = min(max(x, _EPS), 1 - _EPS)
    return log(x / (1 - x))


def _sigmoid(z: float) -> float:
    return 1 / (1 + exp(-z))


def expected_values(p: float, costs: Costs, rates: Rates) -> dict:
    M, C, k, d = costs.margin, costs.return_cost, costs.call_cost, costs.advance_amount
    return {
        "ship": (1 - p) * M - p * C,
        "call": rates.a * ((1 - rates.p_c) * M - rates.p_c * C) - k,
        "advance": rates.b * ((1 - rates.p_a) * M - rates.p_a * (C - d)),
    }


def risk_adjusted_rates(p: float, base: Rates) -> Rates:
    """Shift the base rates (valid at p = REFERENCE_P) to an order with risk p."""
    shift = _logit(p) - _logit(REFERENCE_P)
    return Rates(**{
        name: _sigmoid(_logit(getattr(base, name)) + RISK_SLOPES[name] * shift)
        for name in RISK_SLOPES
    })


def blend(default: float, observed: float | None, n: int) -> float:
    """Use the seller's observed rate once there is enough data, shrunk toward the default."""
    if observed is None or n < MIN_N:
        return default
    return (n * observed + PRIOR_N * default) / (n + PRIOR_N)


# Tie-break order when two EVs are exactly equal: the least intrusive action first.
_ORDER = ("ship", "call", "advance")


def decide(p: float, costs: Costs, rates: Rates, uncertain_band: float) -> Decision:
    """rates are already adjusted for this order (see risk_adjusted_rates)."""
    ev = expected_values(p, costs, rates)
    ranked = sorted(_ORDER, key=lambda a: (-ev[a], _ORDER.index(a)))
    best, second = ranked[0], ranked[1]
    return Decision(
        ev_ship=round(ev["ship"], 2),
        ev_call=round(ev["call"], 2),
        ev_adv=round(ev["advance"], 2),
        recommended=best,
        uncertain=(ev[best] - ev[second]) < uncertain_band,
    )


def risk_level(p: float) -> str:
    if p < 0.20:
        return "low"
    if p < 0.45:
        return "medium"
    return "high"
