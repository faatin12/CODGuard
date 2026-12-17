"""Fixed Bangla/English reason sentences, one pair per feature and direction.

The model gives each feature a contribution (coef × standardized value). The 3 largest by size
become the reasons: "up" sentences for features that raise risk, "down" for those that lower it.
Lane D reviews the Bangla copy.
"""

from math import exp

TOP_N = 3

# code: (up_bn, up_en, down_bn, down_en). {returns}, {delivered} and {price} are filled in.
SENTENCES = {
    "is_new_buyer": (
        "নতুন ক্রেতা, আগে কোনো অর্ডার নেই",
        "New buyer with no past orders",
        "এই ক্রেতা আগেও অর্ডার করেছেন",
        "This buyer has ordered from you before",
    ),
    "prior_returns": (
        "এই ক্রেতা আগে {returns}টি পার্সেল ফেরত দিয়েছেন",
        "Returned {returns} parcel(s) before",
        "এই ক্রেতা আগে কোনো পার্সেল ফেরত দেননি",
        "Has never returned a parcel",
    ),
    "prior_delivered": (
        "আগে পার্সেল গ্রহণের কোনো রেকর্ড নেই",
        "No past delivered parcels",
        "আগে {delivered}টি পার্সেল গ্রহণ করেছেন",
        "Accepted {delivered} parcel(s) before",
    ),
    "address_score": (
        "ঠিকানায় থানা বা বাড়ির নম্বর নেই",
        "Address is missing the area or house number",
        "ঠিকানা সম্পূর্ণ, এলাকা ও বাড়ির নম্বরসহ",
        "Full address with area and house number",
    ),
    "is_dhaka": (
        "ঢাকার বাইরে ডেলিভারি",
        "Delivery outside Dhaka",
        "ঢাকার ভেতরে ডেলিভারি",
        "Delivery inside Dhaka",
    ),
    "price_log": (
        "অর্ডারের মূল্য বেশি (৳{price})",
        "High order value (৳{price})",
        "অর্ডারের মূল্য কম (৳{price})",
        "Low order value (৳{price})",
    ),
    "intent_accepted_price": (
        "চ্যাটে ক্রেতা দাম স্পষ্টভাবে মেনে নেননি",
        "Buyer did not clearly accept the price in chat",
        "চ্যাটে ক্রেতা দাম মেনে নিয়েছেন",
        "Buyer accepted the price in chat",
    ),
    "intent_hesitant": (
        "চ্যাটে ক্রেতা দ্বিধায় ছিলেন বা দরদাম করেছেন",
        "Buyer hesitated or bargained in chat",
        "চ্যাটে কোনো দ্বিধা দেখা যায়নি",
        "No hesitation in chat",
    ),
    "intent_delay": (
        "ক্রেতা পরে সিদ্ধান্ত জানাবেন বলেছেন",
        "Buyer said they would decide later",
        "ক্রেতা দেরি করার কথা বলেননি",
        "Buyer did not postpone the order",
    ),
    "hour_night": (
        "গভীর রাতে অর্ডার করা হয়েছে",
        "Order placed late at night",
        "দিনের বেলায় অর্ডার করা হয়েছে",
        "Order placed during the day",
    ),
}

# Never shown as reasons: has_chat only offsets the intent features for orders without a chat.
_HIDDEN = {"has_chat"}
_INTENT = {"intent_accepted_price", "intent_hesitant", "intent_delay"}


def build(contributions: dict, features: dict) -> list[dict]:
    """contributions: feature → coef × standardized value. Returns [{code, bn, en, direction}]."""
    candidates = {
        name: c for name, c in contributions.items()
        if name not in _HIDDEN and not (name in _INTENT and not features.get("has_chat"))
        and abs(c) > 1e-6
    }
    top = sorted(candidates, key=lambda n: -abs(candidates[n]))[:TOP_N]
    values = {
        "returns": int(features.get("prior_returns", 0)),
        "delivered": int(features.get("prior_delivered", 0)),
        "price": f"{round(exp(features.get('price_log', 0))):,}",
    }
    reasons = []
    for name in top:
        up = candidates[name] > 0
        up_bn, up_en, down_bn, down_en = SENTENCES[name]
        reasons.append({
            "code": f"{name}_{'up' if up else 'down'}",
            "bn": (up_bn if up else down_bn).format(**values),
            "en": (up_en if up else down_en).format(**values),
            "direction": "up" if up else "down",
        })
    return reasons
