# Delivery — Lanes, Day Plan, Demo

## Team Lanes

| Lane | Owner | Area |
|---|---|---|
| A: Web | Coder 1 | Next.js app |
| B: Backend | Coder 2 | Django, models, API, auth, deploy |
| C: AI + voice | Coder 3 | Synthetic data, model, EV engine, OpenRouter, Retell |
| D: Business | Member 4 | Organizer email, Bangla copy review, test chats, seller trials, deck, video, demo script |

The day-by-day plan is in the Day Plan section below.

## Day Plan (15–20 Dec)

Each coder commits and pushes **every day**, from their own account.

| Day | A: Web | B: Backend | C: AI + voice | D: Business |
|---|---|---|---|---|
| 15 Dec | Scaffold Next.js, api.ts, login, layout + language toggle, deploy to Vercel | Scaffold Django, models, admin, auth endpoints, docker compose | **Retell Bangla check**, **OpenRouter model check**, districts.json | **Email the organizers about the commit rule**, write 20 test chats (A/B/C styles), update the deck stack |
| 16 Dec | `/orders/new` paste + form, `/orders/[id]` read-only | `create_order`, extract + orders endpoints, seller isolation, seed_demo | Synthetic generator + ASSUMPTIONS.md, address score, extract.py | Bangla reason sentences + message templates, review the UI copy |
| 17 Dec | Action card, EV chart, decision + override, outcome buttons | Decision/advance/outcome endpoints, **first VPS deploy + Caddy** | train.py + EVAL.md, ev.py + EV unit test, intent.py, wire into assess_order | Test the 3 sample orders on staging, log bugs |
| 18 Dec | Call panel (web call), advance panel | Retell webhook endpoint + signature check, calls endpoint | Retell agent final prompt + post-call analysis, learned EV parameters | Seller trial #1 (one real seller pastes real chats) |
| 19 Dec | `/orders` + review tab, `/dashboard`, `/settings`, CSV tab | CSV import, summary report, simulate_outcomes, store webhook | Phone call bonus test, policy comparison numbers for the deck | Fix list from the trial, demo script, video re-cut with the real app |
| 20 Dec | Mobile polish, error toasts, **feature freeze 18:00** | Tests ([backend/README.md](backend/README.md)), README, offline compose test | README AI disclosure (models, prompts), final EVAL.md | Backup demo recording, rehearsal x2 |

**Integration checkpoints:**

- End of 16 Dec: paste → order → page shows a dummy assessment (fake p is fine).
- End of 17 Dec: real model + EV live on the deployed staging site.
- End of 18 Dec: full loop including a Retell web call and the webhook outcome. **If this misses, switch the agent to DTMF-only mode the next morning.**
- End of 19 Dec: everything on the "must work" list in [overview.md](overview.md) works on the deployed site.

## Demo Script (8 min)

1. Problem (1 min).
2. Paste Samples A, B, C → Ship / Call / Advance, each with its Bangla reasons and EV chart (3 min).
3. Press Call on B → web call; a judge answers in Bangla, gives a corrected address → outcome appears (2 min).
4. Override C to Ship, press Simulate outcomes, the dashboard updates with the control comparison (2 min).
