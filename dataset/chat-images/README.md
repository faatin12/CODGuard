# Chat picture dataset

Eight synthetic Messenger-style screenshots (Bangla, English, Banglish) with a product photo in the chat, for testing `POST /api/orders/extract-image`.

- `chats.json`: source of truth. The chats, the Wikimedia Commons file used as product photo, and the expected fields.
- `orders/<id>/`: one folder per order, generated.
  - `chat.png`: the Messenger-style screenshot (send this to `extract-image`).
  - `product.jpg`: the product photo shown in the chat.
  - `order.json`: language, product, source photo name and the expected fields.
- Regenerate: `backend/.venv/bin/python dataset/chat-images/generate.py` (needs Pillow with raqm, and Noto Sans Bengali). Downloaded photos are kept, so reruns work offline.

Names and phone numbers are made up. Product photos come from Wikimedia Commons under CC0 / CC BY / CC BY-SA licences (file names are in `chats.json`; look up the author on Commons before publishing the images).
