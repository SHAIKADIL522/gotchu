# Architecture

```mermaid
flowchart LR
  U[Customer chat / Ops dashboard<br>Next.js on Vercel] -->|/api rewrite| A[Express API on Render]
  A --> D[(PostgreSQL<br>chats, opt-outs, actions)]
  A -->|idempotency key| T[Mock TMS]
  T -->|NDR events| A
```

A message has a browser-made ID. A proposed change has a server-made ID and key. States: processing, checking, failed, success. STOP skips the queue.
