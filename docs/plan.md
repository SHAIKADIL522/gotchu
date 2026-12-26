# Plan 001: action safety and loading states

Base: existing v6 (Node, Express, PostgreSQL, plain HTML/JS). Backend is not rebuilt; frontend moves to Next.js + React (JavaScript, App Router) in `frontend/`.

## Problems found in the code
1. `agent.js` clears the pending change before the TMS write. On failure or timeout it cannot be retried.
2. `tms.js` builds the key from shipment + action + body, so a deliberate repeat reuses the old key (breaks FR-014).
3. Messages have no ID, so resends are duplicated.
4. `receive()` queues per chat, so STOP waits behind a slow TMS call.

## Two identities
- **Message ID:** made by the browser before the first send, kept with the draft until confirmed. Stops duplicate messages.
- **Action ID:** made by the server when it proposes a change. All confirmations of that proposal share it.

The browser must make the message ID: if the response is lost, it still knows what to ask about.

## Data
New table `gotchu_actions`: primary key (`chat_id`, `id`), so one chat can never read another's action; `kind` (message or TMS action), `body`, `state` (processing, checking, failed, success), `tms_key`, `result`, timestamps.
- Claim by insert (`ON CONFLICT DO NOTHING`) before any side effect.
- File mode and tests use a matching map in the store.
- Existing chat state stays in `gotchu_state`. One server instance only.

## Endpoints
- `POST /api/chat/:id` takes `{ id, text }`; a repeated ID returns the stored result.
- `GET /api/chat/:id/actions/:actionId` returns state and result.
- `POST /api/chat/:id/actions/:actionId/retry` reuses the stored body and `tms_key`.
- Admin messages take an `id` the same way.

## Rules
- TMS rejects the request: Failed.
- Outcome unknown: Checking. The server resends with the same `tms_key` until it gets an answer.
- Server restart: unfinished rows become Checking.
- Message not found on status check: resend with the same ID.
- STOP: record the opt-out before queueing; check it again right before each send or write.

## Frontend (`frontend/`)
- Routes `/chat` and `/dashboard`; one API client in `src/services/api.js`.
- Draft and message ID in `sessionStorage`, five states, STOP always available.
- Each section has its own load, error, Retry and first-load skeleton.
- `/api/*` rewrites to Render.
- Keep `server/public/` until the new screens are verified.
- Keep `server/` as is: `render.yaml` points to it.

## Order
See `tasks.md`.

## Risk
If time runs short, cut skeleton polish first, never action safety.

## Mock TMS
`mock-tms.js` ignores idempotency keys and always returns OK. Add it in step 2, or timeout tests prove nothing. The real TMS is untested.
