# Chat picture dataset

Eight synthetic Messenger-style screenshots (Bangla, English, Banglish) with a product photo in the chat, for testing `POST /api/orders/extract-image`.

- `chats.json`: the chats, the Wikimedia Commons file used as product photo, and the expected fields.
- `labels.json` and `images/`: generated output. `photos/` caches the downloaded photos.
- Regenerate: `backend/.venv/bin/python dataset/chat-images/generate.py` (needs Pillow with raqm, and Noto Sans Bengali).

Names and phone numbers are made up. Product photos come from Wikimedia Commons under CC0 / CC BY / CC BY-SA licences (file names are in `chats.json`; look up the author on Commons before publishing the images).
