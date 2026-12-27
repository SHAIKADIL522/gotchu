# Architecture

```mermaid
flowchart LR
  U["Customer chat and ops dashboard<br>Next.js on Vercel"] -->|/api rewrite| A["Express API on Render"]
  A --> D[("PostgreSQL")]
  A -->|idempotency key| T["TMS sandbox or mock"]
  T -->|"webhook hint + polling"| A
  A -->|masked text, optional| L["Gemini / Groq"]
```

## Data model

- `gotchu_state`: one JSONB row holding chats (log and timeline), NDR events, keys and opt-outs (by AWB and phone hash).
- Actions: one row per message or TMS change, scoped to a chat. States: `processing`, `checking`, `failed`, `success`.
- NDR events: `pending`, then `contacted`, `suppressed` or `needs_desk`.

## Flow

1. Poll the TMS for open NDRs. A webhook only triggers a poll; its body is not trusted.
2. Open a conversation and send the first message.
3. Rules classify the reply; AI is a fallback.
4. Write the change with an idempotency key. Unknown outcomes are rechecked, not assumed failed.

## Trade-offs

| Choice | Gain | Cost |
|---|---|---|
| One JSONB row | Fast to build | One instance only |
| Rules before AI | Predictable, works without keys | Narrower understanding |
| Polling plus webhook hint | Survives missed webhooks | Uses TMS rate limit |
| Shared admin token | Simple | No per-user accounts or audit |
| Free hosting | No cost | Cold starts, polling pauses while asleep |