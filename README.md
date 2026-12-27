# Gotchu: NDR rescue

Recovers failed deliveries (NDRs): contacts the customer in chat, understands the reply, writes the change back to the TMS, and gives ops a console.

- Live app: https://gotchu-topaz.vercel.app
- API: https://gotchu-api.onrender.com (`/health`)

## Test login

1. Open the live app. The first load can take about a minute (free hosting).
2. In the **Admin** box paste "0CO/wemuZTIABfGV514A8SQsQRN1KktxzY8wSrh9hvE=", then click **Open dashboard**.
3. Customer chat: open a chat link from the dashboard.

This token is for evaluation only and will be changed after judging.

## Setup (Node 22+)

Backend:

    cd server
    npm install
    cp .env.example .env    # fill in values
    npm start               # http://localhost:4000

Offline demo with synthetic data, no keys (token `demo`): `npm run demo`

Frontend, with the backend running:

    cd frontend
    npm install
    npm run dev

## Environment variables

See `server/.env.example`.

| Variable | Purpose |
|---|---|
| `PHONE_HASH_KEY` | Required, 32+ characters. Never change it. |
| `ADMIN_TOKEN` | Dashboard access |
| `DATABASE_URL` | PostgreSQL. Blank = local JSON file |
| `TMS_URL`, `TMS_API_KEY` | TMS sandbox |
| `MOCK_TMS`, `DEMO_MODE` | `true` uses synthetic TMS data |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | Optional AI fallback; rules run first |
| `WEBHOOK_SECRET` | TMS webhook verification |
| `EVAL_ENABLED`, `EVAL_TOKEN` | Eval API. The token is optional |
| `BACKEND_URL` (frontend) | Backend URL, no `/api`. Redeploy after changing |

## Endpoints

- `POST /api/eval/conversations`
- `POST /api/eval/conversations/{id}/messages`
- `POST /api/webhooks/tms/ndr/{secret}`
- `GET /health`

## Feature status

| Feature | Status |
|---|---|
| Discovery doc (`docs/discovery.md`) | Done |
| TMS integration (polling, webhook) | Built, tested with mocks. Real sandbox behaviour not fully verified |
| Chat agent: English, Hinglish, Hindi, Tamil | Done |
| Write-back and timeline | Built, idempotency tested against mocks |
| Ops console (Next.js) | Done |
| Safety: STOP opt-out, no refund/discount promises | Done |
| PII masking before AI calls | Partial: pattern-based |
| Eval harness, 300 samples | Done |
| Gemini/Groq fallback | Built, not verified live |
| Per-brand config, voice call, pincode check | Not done |

## Tests

    cd server && npm test && node eval/run.js
    cd frontend && npx playwright install chromium && npm run test:e2e

Server: 56/56 tests pass. Eval (AI disabled): 0 wrong writes.

## Limitations

- Single server instance; most state is one JSON row.
- A STOP cannot recall a request already sent.
- Rate-limit counts reset on restart.
- A chat link is the only access control for a customer chat.
- Free hosting sleeps when idle, which also pauses polling.

## Next

Verify the real TMS and AI providers, move state to relational tables, expire chat links, per-brand config.

## AI usage log

| Tool | Used for |
|---|---|
| Claude (Anthropic) | Deployment debugging, PostgreSQL pool fix, README and architecture doc drafting |
| ADD_OTHER_TOOLS | ADD_WHAT_YOU_USED_THEM_FOR |

See also [ARCHITECTURE.md](ARCHITECTURE.md).