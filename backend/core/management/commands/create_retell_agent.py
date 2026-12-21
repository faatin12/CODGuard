"""Create the Retell LLM + voice agent used for confirmation calls, and print RETELL_AGENT_ID.

Run once: manage.py create_retell_agent [--webhook-url https://<public-host>/api/hooks/retell]
Retell cannot reach localhost, so outcomes only arrive through the webhook when the URL is public (tunnel or VPS).
"""

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from ai.retell import OUTCOMES

PROMPT = """You are the order-confirmation agent of {{shop_name}}, an online shop in Bangladesh. You are on a short phone call with the buyer {{buyer_name}}.
Speak simple, polite Bangla (switch to English if the buyer does). One or two short sentences at a time.
1. Greet, say you are calling from {{shop_name}}, and read back the order: product {{product}}, total {{amount}} taka, delivery address {{address}}.
2. Ask if they confirm the order and the address.
3. Confirmed: thank them and end the call. Cancelled: accept politely and end the call. Address wrong: ask for the correct full address, repeat it back once, then end the call.
4. If you cannot get a clear answer after two tries, thank them and end the call.
Never invent details beyond the order above."""

ANALYSIS = [
    {"type": "enum", "name": "outcome", "choices": sorted(OUTCOMES),
     "description": "confirmed = buyer confirms order and address; cancelled = buyer cancels; wrong_address = address needs correcting; "
                    "no_answer = nobody spoke; unclear = no clear answer."},
    {"type": "string", "name": "corrected_address",
     "description": "The new delivery address the buyer gave, in one line. Empty if the address was not corrected."},
]


class Command(BaseCommand):
    help = "Create the Retell confirmation-call agent"

    def add_arguments(self, parser):
        parser.add_argument("--voice-id", default="11labs-Monika")
        parser.add_argument("--voice-model", default="eleven_v3", help="eleven_v3 can speak Bengali; Retell's default model cannot")
        parser.add_argument("--language", default="hi-IN", help="Retell has no Bangla; hi-IN is the closest")
        parser.add_argument("--webhook-url", default=None)

    def handle(self, *args, **o):
        if not settings.RETELL_API_KEY:
            raise CommandError("Set RETELL_API_KEY in backend/.env first")
        from retell import Retell

        c = Retell(api_key=settings.RETELL_API_KEY)
        llm = c.llm.create(
            general_prompt=PROMPT,
            begin_message="আসসালামু আলাইকুম, {{buyer_name}}। আমি {{shop_name}} থেকে বলছি। আপনার অর্ডারটা একটু কনফার্ম করতে চাই, একটু সময় হবে?",
            start_speaker="agent",
            general_tools=[{"type": "end_call", "name": "end_call", "description": "End the call once the order is confirmed, cancelled, the address is corrected, or the answer stays unclear."}],
        )
        agent = c.agent.create(
            agent_name="CODGuard confirmation",
            response_engine={"type": "retell-llm", "llm_id": llm.llm_id},
            voice_id=o["voice_id"],
            voice_model=o["voice_model"],
            language=o["language"],
            post_call_analysis_data=ANALYSIS,
            **({"webhook_url": o["webhook_url"]} if o["webhook_url"] else {}),
        )
        self.stdout.write(f"RETELL_AGENT_ID={agent.agent_id}")
