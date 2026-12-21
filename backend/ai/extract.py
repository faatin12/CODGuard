"""Order extraction from a pasted Messenger chat.

1. Regex every BD mobile number and normalize it (Bangla digits, spaces, dashes, +88).
2. Replace each number with <PHONE> before anything goes to the LLM.
3. Regex the price and a few labelled fields (name, address) as a fallback.
4. Ask OpenRouter for name, address, product, price, quantity; when it answers, its values win, even empty ones.
The seller always confirms or edits the fields before the order is created.
"""

import re

from core.crypto import PHONE_RE, normalize_phone, to_ascii_digits

from . import llm, prompts
from .address import score as address_score

PHONE_TOKEN = "<PHONE>"

_PRICE_RE = re.compile(
    r"(?:৳\s*(\d[\d,]*))"
    r"|(?:(\d[\d,]*)\s*(?:৳|tk\.?|taka|টাকা|টাকায়|টাকাতেই|টাকার|/-))",
    re.IGNORECASE,
)
_NAME_RE = re.compile(
    r"(?:name\s*(?:is|:)?|amar\s+nam(?:e)?|my\s+name\s+is|nam(?:e)?\s*:?|নাম\s*:?)\s*"
    r"([A-Za-z\u0980-\u09FF][A-Za-z\u0980-\u09FF .]{1,40}?)(?=[,।.\n]|\s+(?:phone|mobile|number|ফোন|মোবাইল|নাম্বার|contact)|$)",
    re.IGNORECASE,
)
_ADDRESS_RE = re.compile(
    r"(?:address|ঠিকানা|thikana|location)\s*(?:is|:|ta)?\s*:?\s*(.+)",
    re.IGNORECASE,
)
# \b does not work after Bangla vowel signs, so a lookahead ends the word.
_ADDRESS_LINE_RE = re.compile(r"^(?:বাসা|বাড়ি|house|flat|basa)(?=[\s,:#\d]|$)", re.IGNORECASE)
_LIVES_RE = re.compile(r"(?:i live|i stay|amar basa)\s+(.+)|(.+থাকি.*)", re.IGNORECASE)
# "address pore dibo" / "ঠিকানা পরে দিব" means the address is missing, not that it is "pore dibo".
_LATER_RE = re.compile(r"^(?:ta\s+)?(?:pore|later|পরে)\b|^(?:ta\s+)?পরে", re.IGNORECASE)
_BARE_NUMBER_RE = re.compile(r"(?<![\d<])(\d{3,6})(?![\d>])")
_NAME_PHONE_RE = re.compile(r"^([A-Za-z\u0980-\u09FF][A-Za-z\u0980-\u09FF .]{1,30}),\s*<PHONE>")
_SPEAKER_RE = re.compile(r"^\s*(?:buyer|seller|customer|me|you)\s*:\s*", re.IGNORECASE)


def find_phones(text: str) -> list[str]:
    phones = []
    for m in PHONE_RE.finditer(to_ascii_digits(text)):
        p = normalize_phone(m.group(0))
        if p and p not in phones:
            phones.append(p)
    return phones


def mask_phones(text: str) -> str:
    """Replace every phone number with <PHONE>. Bangla digits are converted first so none slip through."""
    return PHONE_RE.sub(PHONE_TOKEN, to_ascii_digits(text))


def find_price(masked_text: str) -> float | None:
    """The last currency-tagged amount: in a haggle, the later number is the agreed one."""
    amounts = []
    for m in _PRICE_RE.finditer(masked_text):
        raw = (m.group(1) or m.group(2)).replace(",", "")
        if raw.isdigit() and 10 <= int(raw) <= 1_000_000:
            amounts.append(float(raw))
    if amounts:
        return amounts[-1]
    # No currency word: take the last plain 3–6 digit number on a line that is not an address.
    for line in reversed(_lines(masked_text)):
        if _ADDRESS_RE.search(line) or _ADDRESS_LINE_RE.search(line) or re.search(r"road|house|রোড|বাড়ি", line, re.I):
            continue
        numbers = [float(n) for n in _BARE_NUMBER_RE.findall(line) if 100 <= int(n) <= 1_000_000]
        if numbers:
            return numbers[-1]
    return None


def _lines(masked_text: str) -> list[str]:
    return [_SPEAKER_RE.sub("", line).strip() for line in masked_text.splitlines() if line.strip()]


def find_name(masked_text: str) -> str:
    for line in _lines(masked_text):
        m = _NAME_RE.search(line)
        if m:
            name = m.group(1).strip(" .")
            if name and PHONE_TOKEN not in name:
                return name
        m = _NAME_PHONE_RE.search(line)
        if m:
            return m.group(1).strip()
    return ""


def find_address(masked_text: str) -> str:
    for line in _lines(masked_text):
        m = _ADDRESS_RE.search(line)
        if m:
            value = m.group(1).strip(" ।.")
            return "" if _LATER_RE.search(value) else value
        if _ADDRESS_LINE_RE.search(line):
            return line.strip(" ।.")
    for line in _lines(masked_text):
        m = _LIVES_RE.search(line)
        if m:
            return (m.group(1) or m.group(2)).strip(" ।.")
    return ""


def extract(text: str) -> dict:
    """Return {fields, missing, address_quality, phones, llm_used}. Nothing is saved."""
    phones = find_phones(text)
    masked = mask_phones(text)

    fields = {
        "name": find_name(masked),
        "phone": phones[0] if phones else "",
        "address": find_address(masked),
        "product": "",
        "price": find_price(masked),
        "quantity": 1,
    }

    result = llm.json_call(prompts.EXTRACT_SYSTEM, masked, prompts.EXTRACT_SCHEMA)
    if result:
        # The model read the whole chat, so its empty answer ("no address yet", "no agreed price") beats
        # a regex guess that may have picked up the seller's words. The phone stays regex-only.
        for key in ("name", "address", "product"):
            value = (result.get(key) or "").strip()
            fields[key] = "" if PHONE_TOKEN in value else value
        price = result.get("price")
        fields["price"] = float(price) if isinstance(price, (int, float)) and price > 0 else None
        if isinstance(result.get("quantity"), int) and result["quantity"] > 0:
            fields["quantity"] = result["quantity"]

    quality = address_score(fields["address"])
    missing = [k for k in ("name", "phone", "address", "product", "price") if not fields[k]]
    return {
        "fields": fields,
        "missing": missing,
        "other_phones": phones[1:],
        "address_quality": {
            "score": quality.score,
            "weak": quality.weak,
            "district": quality.district,
            "thana": quality.thana,
        },
        "llm_used": bool(result),
    }
