"""Text-chat stand-in for the Retell confirmation call: an OpenRouter model plays the shop's agent.

Same result shape as a call (outcome + corrected address), so the order updates the same way.
"""

from . import llm
from .retell import OUTCOMES, dynamic_variables

MAX_BUYER_TURNS = 8

SYSTEM = """You are the order-confirmation agent of an online shop in Bangladesh. You chat with the buyer to confirm one order.
Write in the buyer's language (Bangla by default; match English or Banglish if they use it). One or two short sentences per reply.
First message: greet, name the shop, and read back the product, the total amount in taka and the delivery address, then ask if they confirm.
Then: if the buyer confirms, thank them and finish. If they cancel, accept politely and finish. If they say the address is wrong, ask for the right one; once given, finish.
If the answer stays unclear, finish with "unclear".
Never invent details beyond the order below.
Return JSON: reply (your message), done (true when the conversation is over),
outcome ("pending" while chatting, else confirmed | cancelled | wrong_address | unclear),
corrected_address (the buyer's new address in one line, or "" if none)."""

SCHEMA = {
    "name": "chat_turn",
    "strict": True,
    "schema": {
        "type": "object",
        "properties": {
            "reply": {"type": "string"},
            "done": {"type": "boolean"},
            "outcome": {"type": "string", "enum": ["pending", *sorted(OUTCOMES - {"no_answer"})]},
            "corrected_address": {"type": "string"},
        },
        "required": ["reply", "done", "outcome", "corrected_address"],
        "additionalProperties": False,
    },
}


def next_turn(order, transcript: str) -> dict | None:
    """Agent's next reply for the transcript so far ("Agent: ..." / "User: ..." lines). None if the model fails."""
    details = "\n".join(f"{k}: {v}" for k, v in dynamic_variables(order).items() if k != "order_id")
    r = llm.json_call(SYSTEM, f"Order:\n{details}\n\nChat so far:\n{transcript or '(none yet, you write first)'}", SCHEMA)
    if not r or not str(r.get("reply", "")).strip():
        return None
    done = bool(r.get("done")) and r["outcome"] != "pending"
    if transcript.count("User:") >= MAX_BUYER_TURNS and not done:
        done, r["outcome"] = True, "unclear"
    return {"reply": r["reply"].strip(), "done": done,
            "outcome": r["outcome"] if done else None,
            "corrected_address": (r.get("corrected_address") or "").strip() if done else ""}
