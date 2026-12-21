"""Render chats.json as Messenger-style screenshots with a product photo (Wikimedia Commons) in the chat.

Run: backend/.venv/bin/python dataset/chat-images/generate.py
Writes one folder per order: orders/<id>/chat.png, product.jpg (the photo shown in the chat) and order.json
(language, product, source photo, expected fields).
"""
import io
import json
import urllib.parse
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).parent
W, PAD, FS = 540, 18, 22
BN = "/usr/share/fonts/truetype/noto/NotoSansBengali-Regular.ttf"
LATIN = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_BN = ImageFont.truetype(BN, FS)  # no Latin letters, only digits
FONT_EN = ImageFont.truetype(LATIN, FS - 2)


def font_for(text: str):
    return FONT_BN if any("\u0980" <= c <= "\u09ff" for c in text) else FONT_EN
HEAD = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 22)


def photo(name: str, cache: Path) -> Image.Image:
    if not cache.exists():
        url = "https://commons.wikimedia.org/wiki/Special:FilePath/" + urllib.parse.quote(name) + "?width=360"
        req = urllib.request.Request(url, headers={"User-Agent": "codguard-hackathon/1.0"})
        cache.write_bytes(urllib.request.urlopen(req, timeout=30).read())
    return Image.open(cache).convert("RGB")


def wrap(draw, text, max_w):
    lines, cur = [], ""
    for word in text.split(" "):
        trial = f"{cur} {word}".strip()
        if draw.textlength(trial, font=font_for(trial)) <= max_w or not cur:
            cur = trial
        else:
            lines.append(cur)
            cur = word
    return lines + [cur]


def render(chat: dict, product: Path) -> Image.Image:
    d0 = ImageDraw.Draw(Image.new("RGB", (1, 1)))
    max_w = int(W * 0.68)
    items = [("photo", "s", photo(chat["image"], product).resize((300, 300)))]  # shop shares the product first
    for who, text in chat["messages"]:
        items.append(("text", who, wrap(d0, text, max_w - 28)))
    h = 70 + sum(320 if k == "photo" else len(v) * 32 + 22 for k, _, v in items) + PAD
    img = Image.new("RGB", (W, h), "#ffffff")
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 60], fill="#0084ff")
    d.ellipse([PAD, 12, PAD + 36, 48], fill="#ffffff")
    d.text((PAD + 50, 14), "Fashion Hub BD", font=HEAD, fill="#ffffff")
    y = 70
    for kind, who, v in items:
        mine = who == "b"  # buyer bubbles on the left, as in the seller's inbox
        if kind == "photo":
            x = PAD
            img.paste(v, (x, y))
            y += 320
            continue
        bw = int(max(d.textlength(line, font=font_for(line)) for line in v)) + 28
        bh = len(v) * 32 + 14
        x = PAD if mine else W - PAD - bw
        d.rounded_rectangle([x, y, x + bw, y + bh], radius=18, fill="#e4e6eb" if mine else "#0084ff")
        for i, line in enumerate(v):
            d.text((x + 14, y + 7 + i * 32), line, font=font_for(line), fill="#050505" if mine else "#ffffff")
        y += bh + 8
    return img


if __name__ == "__main__":
    chats = json.loads((HERE / "chats.json").read_text())
    for c in chats:
        folder = HERE / "orders" / c["id"]
        folder.mkdir(parents=True, exist_ok=True)
        render(c, folder / "product.jpg").save(folder / "chat.png")
        order = {"lang": c["lang"], "product": c["product"], "photo": c["image"], "expected": c["expected"]}
        (folder / "order.json").write_text(json.dumps(order, ensure_ascii=False, indent=2) + "\n")
    print(f"{len(chats)} orders")
