# Data Model

```
Seller (1:1 User)
  shop_name
  default_margin           ৳, used when an order has no profit field
  return_cost              C, default 150
  call_cost                k, default 3.5 (update after the Retell price check)
  advance_amount           d, default 80
  p_confirm_default        a,   default 0.75
  p_return_after_call      p_c, default 0.20
  p_pay_advance_default    b,   default 0.50
  p_return_after_adv       p_a, default 0.05
  uncertain_band           default 15 (৳): if the top-2 EVs differ by less, the order goes to review
  webhook_token            random, for the store webhook
  control_share            default 0.20

Buyer
  seller FK
  phone_hash               HMAC-SHA256(PHONE_HASH_KEY, normalized phone); unique with seller
  phone_enc                Fernet-encrypted full phone (needed to place calls)
  phone_last3              for masked display "01X****123"
  name
  blocked_by_seller        bool, seller-side warning flag only (never blocks orders)

Order
  seller FK, buyer FK
  source                   paste | form | csv | webhook
  raw_text                 pasted chat (nullable)
  product, quantity, price, profit
  address_raw, district, thana   district/thana filled from ai/address.py
  status                   new | assessed | calling | awaiting_advance | shipped | delivered | returned | cancelled
  is_control               random at creation; control orders get no recommendation shown
  advance_payment_id
  created_at
  resolved_at              when delivered/returned/cancelled

Assessment (1:1 Order, rewritten when re-assessed)
  p_return
  features                 JSON
  reasons                  JSON list of {code, bn, en, direction}
  rates                    JSON {a, p_c, b, p_a} after learning + risk adjustment
  ev_ship, ev_call, ev_adv
  recommended              ship | call | advance
  uncertain                bool
  model_version
  final_action             what the seller chose first (later actions do not change it)
  overridden               bool (never true for control orders)
  override_note            optional one-line reason
  assessed_at, decided_at

CallAttempt
  order FK
  retell_call_id
  mode                     web | phone | chat   (chat = text demo played by OpenRouter, retell_call_id chat-<uuid>)
  status                   created | ongoing | ended | failed
  outcome                  confirmed | cancelled | wrong_address | no_answer | unclear
  corrected_address
  transcript
  disconnection_reason     from Retell
  created_at, ended_at

LoginAttempt               wrong-password limit, see README.md (Security and Privacy)
  key                      keyed hash of the username
  count, started_at
```

**Buyer history is not stored.** Prior delivered and returned counts are computed from that buyer's past orders. No counters to keep in sync.

**Seller isolation:** every queryset starts from `request.user.seller`. Add one base viewset that filters by seller, and have all views use it. Add one test that seller A cannot read seller B's order.
