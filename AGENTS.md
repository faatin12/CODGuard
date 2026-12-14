# Agent Instructions

## Knowledge base: `docs/`

The `docs/` folder is the single source of truth for this project.

- Read the relevant files in `docs/` before starting any task. Do not rely on assumptions when a doc covers the topic.
- Update `docs/` as you work. When you change behavior, architecture, APIs, setup steps, or make a decision, update the matching doc in the same change.
- If no doc covers the topic, add a new file in `docs/` and keep it short and specific.
- If code and docs disagree, tell the user, then fix whichever is wrong.
- Record decisions and their reasons, not just outcomes.

## Git and attribution

- Never add Claude or any AI agent as a contributor or author.
- Do not add `Co-Authored-By` trailers, "Generated with" lines, or any agent attribution to commits, pull requests, issues, or code comments.
- Commits are authored only by the configured git user.

## Environment files

- Backend and frontend each have their own env file. Never share one.
- Backend: `backend/.env`, template `backend/.env.example`.
- Frontend: `frontend/.env.local`, template `frontend/.env.example`.
- Never commit real env files. Commit only the `.env.example` templates, and update them when you add a variable.
