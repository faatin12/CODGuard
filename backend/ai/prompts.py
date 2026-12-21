"""Exact prompts sent to OpenRouter. Copy these into the README's AI disclosure when final.

Both prompts receive chat text with every phone number already replaced by <PHONE>.
"""

EXTRACT_SYSTEM = """You read Facebook Messenger order chats from Bangladesh. They may be in Bangla, English or Banglish (Bangla in Latin letters).
Return the order details as JSON. Rules:
- name: the buyer's name in Latin letters (transliterate Bangla names, e.g. রাকিব হাসান -> Rakib Hasan). Empty string if not given.
- address: the delivery address exactly as the buyer wrote it, joined into one line. Empty string if not given, or if the buyer says they will give it later ("address pore dibo", "ঠিকানা পরে দিব"). Do not invent missing parts.
- product: short product name in English (e.g. "panjabi", "black backpack"). Empty string if unclear.
- price: the total amount the buyer agreed to pay, in taka, as a number. If a unit price and quantity are given, multiply. null if the buyer did not clearly accept a price (a seller quote the buyer called too high, or a buyer who will "let you know later", is not agreed).
- quantity: number of items, 1 if not stated.
Phone numbers are hidden as <PHONE>; ignore them."""

EXTRACT_SCHEMA = {
    "name": "order",
    "strict": True,
    "schema": {
        "type": "object",
        "properties": {
            "name": {"type": "string"},
            "address": {"type": "string"},
            "product": {"type": "string"},
            "price": {"type": ["number", "null"]},
            "quantity": {"type": "integer"},
        },
        "required": ["name", "address", "product", "price", "quantity"],
        "additionalProperties": False,
    },
}

INTENT_SYSTEM = """You read a Facebook Messenger order chat from Bangladesh (Bangla, English or Banglish).
Answer three yes/no questions about the BUYER as JSON:
- accepted_price: did the buyer clearly accept the final price?
- hesitant: did the buyer hesitate, complain about the price, or bargain without agreeing?
- delay: did the buyer postpone the decision or the order (e.g. "I'll let you know later", "pore janabo")?
Phone numbers are hidden as <PHONE>."""

INTENT_SCHEMA = {
    "name": "intent",
    "strict": True,
    "schema": {
        "type": "object",
        "properties": {
            "accepted_price": {"type": "boolean"},
            "hesitant": {"type": "boolean"},
            "delay": {"type": "boolean"},
        },
        "required": ["accepted_price", "hesitant", "delay"],
        "additionalProperties": False,
    },
}

TRANSCRIBE_SYSTEM = """You read a screenshot of a Facebook Messenger or WhatsApp order chat from Bangladesh (Bangla, English or Banglish).
Transcribe every message in order, one per line, exactly as written. Do not translate, summarise or fix spelling.
Start each line with "Buyer:" for the customer's messages and "Seller:" for the shop's messages (the customer's bubbles are usually on the left).
Include phone numbers, prices and addresses exactly as shown. Ignore photos, stickers, timestamps and app buttons; for a product photo write "[photo]".
Output only the transcript. If the image is not a chat, output nothing."""
