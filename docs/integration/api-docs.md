# API docs site (Swagger UI)

A browsable reference of every endpoint, built from a hand-written OpenAPI 3 spec and hosted on Netlify.

- Spec: [`api-docs/openapi.yaml`](../../api-docs/openapi.yaml)
- Page: [`api-docs/index.html`](../../api-docs/index.html) (Swagger UI 5 from the unpkg CDN, no build step)
- Live site: https://codguard-api-docs.netlify.app (Netlify project `codguard-api-docs`)

## Decisions

- **Hand-written spec, not generated.** The views are plain DRF `APIView`s whose responses are built in code, so `drf-spectacular` would produce empty response schemas. A hand-written spec documents the real shapes and adds no backend dependency.
- **"Try it out" is turned off.** The API uses a Django session cookie plus CSRF, and the backend sends no CORS headers. A page on the Netlify domain cannot call it, so the button would only produce confusing errors. The page is a reference.
- **Separate folder at the repo root**, so Netlify publishes only the two static files and nothing from `backend/` or `frontend/`.

## Keeping it in sync

[api-contract.md](api-contract.md) stays the source of truth. When you change an endpoint, update the contract and `openapi.yaml` in the same change. Check the spec with:

```bash
npx @redocly/cli lint api-docs/openapi.yaml
```

The remaining warnings (no `operationId`, no tag descriptions) are style only.

## Redeploy

```bash
cd api-docs
npx netlify-cli deploy --prod --dir .
```

The folder is linked to the Netlify project through `api-docs/.netlify/state.json` (ignored by git). On a new machine, run `npx netlify-cli login`, then `npx netlify-cli link` and pick `codguard-api-docs`.
