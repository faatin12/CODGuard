"""Address quality score, 0–1. Pure Python against data/districts.json; no LLM.

Points:
  district found (or implied by a known area)   0.20
  area / thana found                            0.20
  house, road, flat, block or sector number     0.35
  landmark ("near", "পাশে", "opposite" ...)     0.05
  amount of detail (word count, up to 8)        0.20
  vague wording ("somewhere", "দিকে" ...)       −0.20

Without a house or road number an address stays below the 0.5 "weak" line.
"""

import json
import re
import unicodedata
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

from core.crypto import to_ascii_digits

DATA_FILE = Path(__file__).resolve().parent.parent / "data" / "districts.json"
WEAK_BELOW = 0.5

_NUMBERED = re.compile(
    r"(?:house|road|rd|flat|block|sector|lane|holding|plot|avenue|ave|bari|basa|"
    r"বাড়ি|বাসা|বাসা নং|রোড|লেন|সেক্টর|ব্লক|ফ্ল্যাট|হোল্ডিং|সড়ক|প্লট)\s*(?:no\.?|নং|#|:)?\s*[-:]?\s*\d+"
    r"|#\s*\d+|\b\d+\s*/\s*\d+|\b\d+[a-z]\b",
    re.IGNORECASE,
)
_LANDMARK = re.compile(
    r"\b(?:near|beside|opposite|behind|next to|pashe|kache|samne|nearby)\b|পাশে|কাছে|বিপরীতে|সামনে|পেছনে|মোড়",
    re.IGNORECASE,
)
_VAGUE = re.compile(
    r"\b(?:somewhere|around|don'?t remember|not sure|later|pore dibo|pore debo)\b|দিকে|কোথাও|পরে দিব|পরে দেব",
    re.IGNORECASE,
)


@dataclass
class AddressQuality:
    score: float
    district: str | None
    thana: str | None
    parts: dict = field(default_factory=dict)

    @property
    def weak(self) -> bool:
        return self.score < WEAK_BELOW


def _norm(text: str) -> str:
    return unicodedata.normalize("NFC", to_ascii_digits(text or "")).lower()


@lru_cache(maxsize=1)
def _gazetteer():
    """[(pattern, district_en, area_en_or_None)], longest names first so 'mirpur dohs' beats 'mirpur'."""
    data = json.loads(DATA_FILE.read_text(encoding="utf-8"))
    entries = []
    for d in data["districts"]:
        for name in {d["en"].lower(), d["bn"], *d.get("aliases", [])}:
            entries.append((_norm(name), d["en"], None))
        for a in d.get("areas", []):
            for name in {a["en"].lower(), a["bn"], *a.get("aliases", [])}:
                entries.append((_norm(name), d["en"], a["en"]))
    entries.sort(key=lambda e: -len(e[0]))
    compiled = []
    for name, district, area in entries:
        if name.isascii():
            pattern = re.compile(r"(?<![a-z])" + re.escape(name) + r"(?![a-z])")
        else:
            # Bangla words take suffixes (কুমিল্লায়, ঢাকার), so match as a prefix of a word.
            pattern = re.compile(re.escape(name))
        compiled.append((pattern, district, area))
    return compiled


def find_place(text: str) -> tuple[str | None, str | None]:
    """Return (district, area) in English. An area implies its district."""
    t = _norm(text)
    district = area = None
    for pattern, d, a in _gazetteer():
        if not pattern.search(t):
            continue
        if a and area is None:
            area = a
            district = district or d
        elif a is None and district is None:
            district = d
        if district and area:
            break
    # An area from another district than the one named (e.g. "Sherpur, Bogura") → trust the district.
    return district, area


def score(address: str) -> AddressQuality:
    text = _norm(address)
    if not text.strip():
        return AddressQuality(0.0, None, None, {"empty": True})

    district, thana = find_place(text)
    # Split on spaces and punctuation: \w+ breaks Bangla words at vowel signs.
    words = len([w for w in re.split(r"[\s,;:।.()\-]+", text) if w])
    parts = {
        "district": 0.20 if district else 0.0,
        "thana": 0.20 if thana else 0.0,
        "number": 0.35 if _NUMBERED.search(text) else 0.0,
        "landmark": 0.05 if _LANDMARK.search(text) else 0.0,
        "detail": round(0.20 * min(1.0, words / 8), 3),
        "vague": -0.20 if _VAGUE.search(text) else 0.0,
    }
    value = max(0.0, min(1.0, sum(parts.values())))
    return AddressQuality(round(value, 3), district, thana, parts)
