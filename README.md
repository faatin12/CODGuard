# CODGuard

Helps online sellers in Bangladesh decide, before dispatch, whether to ship an order, call the buyer, or ask for the delivery charge in advance.

## Aethermind 2026

- Team: [name] | Category: 2.3 Daily Goods (FMCG) and Retail
- SDG: Target 8.3
- Live app: [link] | Deck: [link] | Video: [link]

## Status

Round 2 build (11–20 Dec 2026). Build plan: [docs/](docs/README.md).

## Problem

When a buyer refuses a cash-on-delivery parcel, the seller earns nothing and still pays delivery and return charges. Courier history checks cannot assess new buyers, and a delivery-success percentage does not tell the seller what to do.

## Solution

1. The seller pastes a Messenger chat, fills a form, uploads a CSV, or sends orders through a store webhook.
2. CODGuard extracts the order details, scores the address, and estimates the chance of return.
3. For each of the three options (ship, call, advance), it estimates the expected earnings and recommends the highest. It shows the reasons in Bangla. Uncertain orders go to the seller for review.
4. A call can be placed by an automated Bangla voice agent, which asks the buyer to confirm, cancel or correct the address.
5. Delivery results improve later estimates and feed a savings report. The report compares against a random 20% control group.

The seller always makes the final decision. No buyer is blocked automatically.

## Stack

| Part | Technology |
|---|---|
| Frontend | Next.js (TypeScript), Tailwind, shadcn/ui — hosted on Vercel |
| Backend | Django + Django REST Framework, PostgreSQL — hosted on a VPS with Caddy |
| Risk model | Logistic regression (scikit-learn), trained on synthetic data |
| Decision | Our own expected-earnings method |
| LLM | OpenRouter (order extraction and chat-intent questions) |
| Voice | Retell AI (Bangla confirmation calls, web and phone) |

## Repository layout

```
backend/   Django API, risk model, decision engine
frontend/  Next.js app
docs/      build plan and decisions
```

## Running locally

[To be added once the backend and frontend are scaffolded.]

## Privacy

- Each seller's data is kept separate. There is no shared or public blacklist.
- Phone numbers are encrypted at rest and masked on screen.
- Phone numbers are removed from chat text before it is sent to any LLM.
- Calls name the shop, state that the voice is automated, and are not recorded without consent.
- Every recommendation shows its reasons, and the seller can override it.

## Honest limits

The risk model is trained on synthetic data from our own generator, whose assumptions are listed in `backend/ml/ASSUMPTIONS.md`. Results show that the system works end to end. They do not show real-world accuracy. That will be measured in a pilot with a control group.

---

## AI Usage Disclosure

This project was developed with assistance from AI-powered tools. We disclose their use to maintain transparency and acknowledge their contribution to the development process.

### AI Tools Used

| AI Tool | Purpose |
|---|---|
| ChatGPT (OpenAI) | Brainstorming, code assistance, debugging, and documentation. |
| Claude (Anthropic) | Architecture suggestions, code review, implementation assistance, and the build plan in `docs/`. |
| GitHub Copilot | Code completion and development assistance. |

### AI APIs and Models

| Service | Model | Used for |
|---|---|---|
| OpenRouter | [primary model — to be chosen] | Extracting name, address, product and price from pasted chats (phone numbers removed first) |
| OpenRouter | [same model] | Three yes/no chat-intent questions: accepted price, hesitant, delay |
| OpenRouter | [fallback model] | Used when the primary model fails or times out |
| Retell AI | [voice and LLM — to be chosen] | Automated Bangla confirmation calls and post-call outcome extraction |

The return-risk model, address scoring and the recommendation method are our own code and do not use external AI services. The exact prompts will be listed here once they are final.

### Human Contribution and Oversight

All AI-assisted outputs were reviewed, evaluated, and modified by the development team where necessary.

The development team is responsible for the final implementation, testing, and functionality of the project.

## Team

[Name, role, GitHub username]

## License

MIT
