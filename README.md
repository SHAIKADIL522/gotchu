# Gotchu: NDR rescue
    cd server && npm install && cp .env.example .env   # fill keys
    npm test && npm start                               # console: http://localhost:4000
DATABASE_URL blank = local file. TMS_API_KEY is used by the console. ADMIN_TOKEN protects it.
`web/index.html` is the earlier design mock with sample data; the live console is `server/public`.

## Not done / limits
Branded Next.js UI and transitions, Prisma tables, webhooks and polling of new NDRs, rescued % (needs delivery status), 300-conversation eval, cost tracking, per-brand config, full PII masking (names), deployment. Reminders and openers are English only. State is one JSON row, single process. TMS response shapes are unverified.

## NDR pilot lifecycle (pilot schema only)
The current adapter in `server/src/ndr.js` expects pilot fields `ndr_id` (string), `awb` (string), `reason_code` (string), and `customer.phone` (string or number). The live `/v1/ndr` response has not yet been verified; update only `parsePilotNdr()` when that response is available.

Events are persisted as `pending`, then become `contacted` only in the same state transaction that stores the conversation and opening chat-log message. Opted-out events become `suppressed`; invalid phones and events reaching five failed processing attempts become `needs_desk`. Pending events are retried during polling and after the poller starts on process boot. The ops console displays `needs_desk` events.

Polling and the webhook signal both call the same TMS-fetch-and-process flow. Webhook bodies are not trusted as event data. The baseline is single-instance only. Configure `DATABASE_URL`, `PHONE_HASH_KEY` (stable, at least 32 characters), `TMS_URL`, `TMS_API_KEY`, and `ADMIN_TOKEN`; ensure the hosting plan does not sleep. The one-row PostgreSQL store is the baseline, not a multi-instance concurrency solution.


## Render deployment: mock TMS + PostgreSQL

The server supports mock TMS independently from storage. Set `MOCK_TMS=true` to use synthetic NDR/TMS responses. Set `DATABASE_URL` to a PostgreSQL connection string to persist state. When `DATABASE_URL` is present it takes precedence over local JSON-file storage, even if `DEMO_MODE=true`. Do not set `DEMO_MODE=true` for the Render pilot; use `MOCK_TMS=true` and `DEMO_MODE=false`.

Recommended Render service settings (configure the service root as `server`):

- Build command: `npm ci`
- Start command: `npm start`
- Health check path: `/health`
- Runtime: Node.js 22 or later

Required environment variables: `NODE_ENV=production`, `MOCK_TMS=true`, `DEMO_MODE=false`, `DATABASE_URL` (Render internal PostgreSQL URL), `PHONE_HASH_KEY` (stable random secret, at least 32 characters), `ADMIN_TOKEN` (strong random secret), `WEBHOOK_SECRET` (strong random secret), and `EVAL_ENABLED=false`. `TMS_API_KEY` is not needed in mock mode. Never commit production secrets.

The mock TMS currently provides five synthetic NDR records (`DEMO001` through `DEMO005`) and simulated successful write responses. It is for integration/demo verification only, not real carrier operations. PostgreSQL currently stores the application state in one JSONB row (`gotchu_state`, id 1). This is a single-instance pilot design; do not scale the Render service to multiple instances without replacing the store with concurrency-safe relational tables/locking.

`/api/eval/*` is disabled by default. If enabled, set a separate `EVAL_TOKEN`; every eval request must send `Authorization: Bearer <EVAL_TOKEN>`. Keep it disabled on a public demo unless needed.


For a controlled STOP-persistence demo, the admin-only `POST /api/admin/mock-ndr` route is available only when `MOCK_TMS=true`. It accepts `{ "ndr_id": "TEST-2", "awb": "TEST-AWB-2", "reason_code": "CUSTOMER_NOT_REACHABLE", "phone": "9000000000" }` and sends that synthetic event through the same NDR lifecycle. Use it to verify that a STOP from one AWB suppresses another AWB for the same phone. Never enable mock TMS on a real customer environment.

## Next.js frontend (`frontend/`)
Local: run the backend, then `cd frontend && npm install && npm run dev`. Open `/dashboard` or `/chat?id=<chat id>`.

Vercel: set Root Directory to `frontend`, set `BACKEND_URL` to the Render URL, then deploy. Redeploy if it changes.

The old screens in `server/public/` remain until the new ones are verified live.

## Submission notes (v6)
Scope: mock TMS with synthetic data. Real TMS and live Gemini/Groq are out of scope; the AI fallback code is present and off without keys. No payments.

Checks: `cd server && npm test && node eval/run.js`; `cd frontend && npx playwright install chromium && npm run test:e2e`.

Render variables: `MOCK_TMS=true`, `DEMO_MODE=false`, `DATABASE_URL`, `PHONE_HASH_KEY` (never change it), `ADMIN_TOKEN`, `WEBHOOK_SECRET`, `EVAL_ENABLED=false`. Vercel: `BACKEND_URL`.

Live URLs: backend `TODO`, frontend `TODO`.

Limitations: one server instance; a STOP cannot recall a request already sent; idempotency is proven only against the mock; rate-limit counts reset on restart; a chat link is the only access control for a customer chat.

Future: real TMS verification, AI testing, separate dashboard endpoints, customer link expiry.

## Dashboard pages
`/dashboard`, `/dashboard/shipments`, `/conversations`, `/desk-cases`, `/analytics`, `/settings` (all under `/dashboard`). Desk case notes and resolve save via `POST /api/admin/cases`. Set `ADMIN_TOKEN` on the server and `BACKEND_URL` on the frontend.

Dashboard sign-in stores the admin token in an HttpOnly, SameSite=Strict cookie for 8 hours.
Browser tests: `cd frontend && npx playwright install chromium && npm run test:e2e`.
Deploy: backend on Render (`render.yaml`), then `frontend/` on Vercel with `BACKEND_URL`.
