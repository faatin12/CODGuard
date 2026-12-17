"""Chat intent: did the buyer accept the price, hesitate, or delay?

OpenRouter answers three yes/no questions. If it is not configured or fails, our own keyword
classifier answers instead (the fallback promised in the Round 1 document). No chat → all False.
"""

import re

from . import llm, prompts
from .extract import mask_phones

_KEYWORDS = {
    "accepted_price": [
        r"\bi'?ll take\b", r"\btake it\b", r"\bworks for me\b", r"\bis fine\b", r"\bconfirm\b", r"\bdeal\b",
        r"\bnibo\b", r"\bnite chai\b", r"\bthik ache\b", r"\bokay\b", r"\border korbo\b",
        r"নিব", r"নেব", r"ঠিক আছে", r"দিয়ে দেন", r"দেন", r"কনফার্ম", r"অর্ডার করব",
    ],
    "hesitant": [
        r"\bbudget\b", r"\bdiscount\b", r"\bexpensive\b", r"\btoo much\b", r"\bover my\b",
        r"\bbeshi\b", r"\bkomano\b", r"\bkom\b", r"\bshort\b", r"\bhole\s+(?:ekhon|amar)\b", r"\beasy hoto\b",
        r"বেশি", r"কমানো", r"কম", r"বাজেট", r"হলে ভালো", r"হলে এখনই",
    ],
    "delay": [
        r"\blater\b", r"\bget back\b", r"\bthink about\b", r"\btomorrow\b", r"\blet me know\b",
        r"\bpore\b", r"\bjanabo\b", r"\bthak\b", r"\bsalary\b", r"\bconfirm korte parchi na\b",
        r"পরে", r"জানাব", r"জানাচ্ছি", r"চিন্তা করে", r"নিচ্ছি না",
    ],
}
_COMPILED = {k: [re.compile(p, re.IGNORECASE) for p in v] for k, v in _KEYWORDS.items()}


def keyword_intent(text: str) -> dict:
    hits = {k: any(p.search(text) for p in pats) for k, pats in _COMPILED.items()}
    # A buyer who postpones has not accepted, whatever polite words came before.
    if hits["delay"]:
        hits["accepted_price"] = False
    return hits


def classify(text: str | None) -> dict:
    """Return {accepted_price, hesitant, delay, source}. source is llm, keywords or none."""
    if not text or not text.strip():
        return {"accepted_price": False, "hesitant": False, "delay": False, "source": "none"}
    masked = mask_phones(text)
    result = llm.json_call(prompts.INTENT_SYSTEM, masked, prompts.INTENT_SCHEMA)
    if result and all(isinstance(result.get(k), bool) for k in ("accepted_price", "hesitant", "delay")):
        return {**{k: result[k] for k in ("accepted_price", "hesitant", "delay")}, "source": "llm"}
    return {**keyword_intent(masked), "source": "keywords"}
