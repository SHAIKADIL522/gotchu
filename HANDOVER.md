# Gotchu: Handover

## 1. Run the demo locally

No API keys needed. All data is synthetic.

```bash
cd server
npm install
npm run demo
```

Open http://localhost:4000 and use the token `demo`.

## 2. Run the tests

```bash
cd server
node --test --test-force-exit
node eval/run.js
```

- Tests: 46 of 46 pass.
- Eval: 300 of 300 with AI disabled (rule-based), 0 wrong writes.
- **Known issue:** without `--test-force-exit` the test run does not exit. Cause not yet found.

## 3. Host the demo on Render

| Setting | Value |
|---|---|
| Root directory | `server` |
| Build command | `npm install` |
| Start command | `npm start` |

Environment variables:

1. Copy the values from `demo.env`. Check that `DEMO_MODE` is among them.
2. Replace `ADMIN_TOKEN` and `PHONE_HASH_KEY` with your own long random values.

Demo storage resets on every redeploy.

## 4. Real use

> **Warning:** with `TMS_URL` and `TMS_API_KEY` set, the app messages **every open NDR** (non-delivery report).

Leave `DEMO_MODE` unset, then set:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres database |
| `PHONE_HASH_KEY` | Key for hashing phone numbers |
| `ADMIN_TOKEN` | Admin access |
| `WEBHOOK_SECRET` | Webhook verification |
| `TMS_URL`, `TMS_API_KEY` | TMS connection |
| `GEMINI_*` | Gemini settings |
| `GROQ_*` | Groq settings |

## 5. Not verified

These have not been tested against the real services:

- TMS
- Gemini
- Groq
- Postgres

## 6. Frontend

Run and deploy steps are not yet documented. The code is in `frontend/`.