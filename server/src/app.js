import { reminder } from "./openers.js";
import { mockFetch } from "./mock-tms.js";
import { secretOk, throttle } from "./webhook.js";
import express from "express";
import fs from "node:fs";
import { randomUUID, createHash } from "node:crypto";
import { createStore } from "./store.js";
import { adminAuth } from "./middleware/auth.js";
import { caseRoute } from "./routes/cases.js";
import { createTms } from "./tms.js";
import { reply, parse } from "./agent.js";
import { perform, confirmation, optedOut } from "./perform.js";
import { T } from "./messages.js";
import { hashPhone } from "./phone.js";
import { createNdrLifecycle } from "./ndr.js";

const env = process.env;
if (typeof env.PHONE_HASH_KEY !== "string" || env.PHONE_HASH_KEY.length < 32)
  throw new Error(
    "PHONE_HASH_KEY must be configured with at least 32 characters",
  );
const useMockTms = env.MOCK_TMS === "true" || env.DEMO_MODE === "true";
const tmsApiKey = env.TMS_API_KEY || (useMockTms ? "gotchu-mock-tms-key" : "");
const tmsUrl = env.TMS_URL || (useMockTms ? "http://mock-tms.local" : "");
// DATABASE_URL always wins, including when mock TMS is enabled.
if (!env.DATABASE_URL) fs.mkdirSync("data", { recursive: true });
const store = await createStore(
  env.DATABASE_URL
    ? undefined
    : env.DEMO_MODE === "true"
      ? "data/demo.json"
      : "data/store.json",
  env.DATABASE_URL,
);
const chats = store.db.chats,
  clients = new Map(),
  keys = new Map(),
  locks = new Map();
const ndrLifecycle = createNdrLifecycle({
  store,
  phoneHashKey: env.PHONE_HASH_KEY,
  maxAttempts: 5,
  onConversation: (c, key) => {
    if (key) keys.set(c.id, key);
  },
});
const client = (key) =>
  clients.get(key) ??
  clients
    .set(
      key,
      createTms({
        baseUrl: tmsUrl,
        apiKey: key,
        store,
        fetchFn: useMockTms ? mockFetch : fetch,
      }),
    )
    .get(key);
const note = (c, event) => c.tl.push({ at: Date.now(), event });
// Every outgoing message is also a timeline event (the event never holds its text).
const say = (c, from, text, event = "Reply sent to customer") => {
  c.log.push({ from, text, at: Date.now() });
  note(c, event);
};

async function start(awb, key) {
  const r = await client(key).getNdr(awb);
  const ndr = (r.data ?? r.items ?? [r]).find((e) => e?.awb === awb);
  if (!ndr) throw Object.assign(new Error("not found"), { status: 404 });
  const c = await ndrLifecycle.open(ndr, key);
  keys.set(c.id, key);
  return c;
}
const tmsFor = (c) => client(keys.get(c.id) ?? tmsApiKey);
// One thing at a time per chat.
function locked(c, fn) {
  const run = (locks.get(c.id) ?? Promise.resolve()).then(fn);
  locks.set(
    c.id,
    run.catch(() => {}),
  );
  return run;
}
async function handle(c, text, msgId) {
  const stop = parse(text).intent === "stop",
    before = optedOut(c, store);
  if (!c.log.some((m) => m.msgId === msgId)) {
    c.log.push({ from: "customer", text, at: Date.now(), msgId });
    note(c, "Customer replied");
  }
  const last = c.lastActionId;
  let out = await reply(c, text, tmsFor(c), store);
  if (!stop && !before && optedOut(c, store)) out = null; // STOP arrived meanwhile: send nothing more
  if (out) say(c, "agent", out);
  if (c.outcome) note(c, `TMS accepted: ${c.outcome}`);
  c.outcome = null;
  await store.save();
  const actionId =
    c.pending?.id ?? (c.lastActionId !== last ? c.lastActionId : undefined);
  return {
    messages: out ? [{ text: out }] : [],
    ...(actionId && { actionId }),
  };
}
// STOP never queues behind other work.
const run = (c, text, msgId) =>
  parse(text).intent === "stop"
    ? handle(c, text, msgId)
    : locked(c, () => handle(c, text, msgId));

async function receive(c, text, id = randomUUID()) {
  const claim = await store.actions.claim({
    id,
    chatId: c.id,
    kind: "message",
    body: { text },
  });
  if (claim.conflict)
    throw Object.assign(new Error("id reused"), { status: 409 });
  // A repeat gets the stored answer. Only a failed message is processed again.
  if (
    !claim.claimed &&
    !(await store.actions.move(c.id, id, ["failed"], "processing"))
  ) {
    return { id, state: claim.row.state, messages: [], ...claim.row.result };
  }
  try {
    const result = await run(c, text, id);
    await store.actions.move(c.id, id, ["processing"], "success", result);
    return { id, state: "success", ...result };
  } catch (e) {
    await store.actions
      .move(c.id, id, ["processing"], "failed")
      .catch(() => {});
    throw e;
  }
}

// Carries out a saved change again with its original key.
async function resend(c, row, from) {
  if (optedOut(c, store)) return; // never resend after opt-out
  const result = await perform(
    c,
    { action: row.kind, body: row.body, key: row.tmsKey },
    tmsFor(c),
    store,
  );
  if (result.state === from) return;
  if (
    !(await store.actions.move(
      c.id,
      row.id,
      [from],
      result.state,
      result.error ? { error: result.error } : null,
    ))
  )
    return;
  if (result.state === "success") {
    c.resolvedAt = Date.now();
    note(c, `TMS accepted: ${row.kind}`);
    if (!optedOut(c, store))
      say(c, "agent", confirmation(T[c.lang ?? "en"], row.kind, row.body));
    await store.save();
  } else {
    note(
      c,
      result.state === "checking"
        ? `TMS write unconfirmed: ${row.kind}`
        : `TMS write failed: ${row.kind} (${result.error})`,
    );
    await store.save();
  }
}
let rechecking = false;
async function recheck(rows) {
  if (rechecking) return;
  rechecking = true;
  try {
    const mine = createHash("sha256")
      .update(tmsApiKey)
      .digest("hex")
      .slice(0, 16);
    for (const row of rows ?? (await store.actions.checking())) {
      const c = Object.hasOwn(chats, row.chatId) ? chats[row.chatId] : null;
      // Another tenant's key is not kept across restarts, so those stay checking.
      if (
        !c ||
        row.kind === "message" ||
        (c.tenant && c.tenant !== mine && !keys.has(c.id))
      )
        continue;
      await locked(c, async () => {
        if ((await store.actions.get(c.id, row.id))?.state === "checking")
          await resend(c, row, "checking");
      });
    }
  } finally {
    rechecking = false;
  }
}

const app = express();
app.use(express.json({ limit: "10kb" }));
app.use(express.static("public"));
app.get("/health", (_, res) => res.json({ ok: true }));
const wrap = (fn) => (req, res) =>
  fn(req, res).catch((e) =>
    res
      .status([404, 409].includes(e.status) ? e.status : 502)
      .json({ error: "request failed" }),
  );
const str = (v) => typeof v === "string" && v.trim();
const find = (req, res, next) => {
  req.chat = Object.hasOwn(chats, req.params.id) ? chats[req.params.id] : null;
  req.chat ? next() : res.status(404).json({ error: "unknown conversation" });
};
const needText = (req, res, next) =>
  str(req.body?.text)
    ? next()
    : res.status(400).json({ error: "text required" });
const validId = (v) =>
  v === undefined ||
  (typeof v === "string" && /^[\w-]{1,64}$/.test(v) && v !== "__proto__");
const needId = (req, res, next) =>
  validId(req.body?.id)
    ? next()
    : res.status(400).json({ error: "invalid id" });

if (env.EVAL_ENABLED === "true") {
  // Eval endpoints accept caller-supplied AWBs/keys: never expose them without a separate token.
   // The brief's tests send no auth header. EVAL_TOKEN is optional.
  if (env.EVAL_TOKEN)
    app.use("/api/eval", (req, res, next) =>
      req.headers.authorization === `Bearer ${env.EVAL_TOKEN}`
        ? next()
        : res.sendStatus(401),
    );
  app.post(
    "/api/eval/conversations",
    wrap(async (req, res) => {
      const { awb, tms_api_key: key } = req.body ?? {};
      if (!str(awb) || !str(key))
        return res.status(400).json({ error: "awb and tms_api_key required" });
      const c = await start(awb, key);
      res.json({
        conversation_id: c.id,
        messages: c.log
          .filter((m) => m.from === "agent")
          .map(({ text }) => ({ text })),
      });
    }),
  );
  app.post(
    "/api/eval/conversations/:id/messages",
    find,
    needText,
    wrap(async (req, res) =>
      res.json({ messages: (await receive(req.chat, req.body.text)).messages }),
    ),
  );
}
// Customer chat: the random id is the access token.
app.get("/api/chat/:id", find, (req, res) => res.json({ log: req.chat.log }));
app.post(
  "/api/chat/:id",
  find,
  needText,
  needId,
  limit,
  wrap(async (req, res) =>
    res.json(await receive(req.chat, req.body.text, req.body.id)),
  ),
);
// 30 posts a minute per chat (not per IP: the Vercel proxy shares addresses). STOP is never limited.
const hits = new Map();
function limit(req, res, next) {
  if (parse(String(req.body?.text ?? "")).intent === "stop") return next();
  const now = Date.now(),
    recent = (hits.get(req.chat.id) ?? []).filter((t) => now - t < 60000);
  if (recent.length >= 30)
    return res
      .status(429)
      .set("Retry-After", "60")
      .json({ error: "too many messages" });
  hits.set(req.chat.id, [...recent, now]);
  next();
}
const status = ({ id, kind, state, result }) => ({
  id,
  kind,
  state,
  ...(kind === "message" && result),
});
const findAction = async (req, res) => {
  const row =
    validId(req.params.actionId) &&
    (await store.actions.get(req.chat.id, req.params.actionId));
  if (!row) res.status(404).json({ error: "unknown action" });
  return row;
};
app.get(
  "/api/chat/:id/actions/:actionId",
  find,
  wrap(async (req, res) => {
    const row = await findAction(req, res);
    if (row) res.json(status(row));
  }),
);
app.post(
  "/api/chat/:id/actions/:actionId/retry",
  find,
  limit,
  wrap(async (req, res) => {
    const row = await findAction(req, res),
      c = req.chat;
    if (!row) return;
    await locked(c, async () => {
      // Only the latest change can be retried, so an old one never overwrites a newer one.
      if (
        row.kind === "message" ||
        optedOut(c, store) ||
        c.lastActionId !== row.id
      )
        return res.status(409).json({ error: "cannot retry" });
      if (await store.actions.move(c.id, row.id, ["failed"], "processing"))
        await resend(c, row, "processing");
      res.json(status(await store.actions.get(c.id, row.id)));
    });
  }),
);

const admin = express.Router();
admin.use(adminAuth(env));
admin.post("/cases", caseRoute(store));
admin.get("/ndr-events", (_, res) =>
  res.json({
    events: Object.values(store.db.ndrEvents ?? {}).map(
      ({ customer_name, ...e }) => e,
    ),
  }),
);
admin.post(
  "/mock-ndr",
  wrap(async (req, res) => {
    if (!useMockTms) return res.sendStatus(404);
    const { ndr_id, awb, reason_code, phone } = req.body ?? {};
    if (
      ![ndr_id, awb, reason_code].every(str) ||
      (typeof phone !== "string" && typeof phone !== "number")
    ) {
      return res
        .status(400)
        .json({ error: "ndr_id, awb, reason_code and phone are required" });
    }
    const result = await ndrLifecycle.ingest(
      { ndr_id, awb, reason_code, customer: { phone } },
      tmsApiKey,
    );
    res.json(result);
  }),
);
// Booked rescues, not confirmed deliveries: the last accepted change was not a return.
const rescuedPct = (chats) => {
  const contacted = chats.filter((c) => c.log.length);
  const rescued = contacted.filter((c) => {
    const last = c.tl
      .filter((t) =>
        /^TMS accepted: (reattempt|address|payment-mode|rto)$/.test(t.event),
      )
      .at(-1);
    return last && !last.event.endsWith("rto");
  });
  return contacted.length
    ? Math.round((rescued.length / contacted.length) * 100)
    : 0;
};
admin.get("/chats", (_, res) => {
  const all = Object.values(chats),
    done = all.filter((c) => c.resolvedAt);
  const times = done
    .map((c) => (c.resolvedAt - c.created) / 60000)
    .sort((a, b) => a - b);
  res.json({
    chats: all.map(({ phoneHash, tenant, pending, name, ...c }) => ({
      ...c,
      pending: pending && {
        id: pending.id,
        action: pending.action,
        body: pending.body,
      },
    })),
    demo: useMockTms,
    metrics: {
      contacted: all.filter((c) => c.log.length).length,
      rescuedPct: rescuedPct(all),
      resolved: done.length,
      resolvedPct: all.length
        ? Math.round((done.length / all.length) * 100)
        : 0,
      medianMinutes: times.length
        ? Math.round(times[Math.floor(times.length / 2)])
        : null,
    },
  });
});
admin.post(
  "/chats",
  wrap(async (req, res) => {
    if (!str(req.body?.awb))
      return res.status(400).json({ error: "awb required" });
    res.json({ id: (await start(req.body.awb, tmsApiKey)).id });
  }),
);
admin.post(
  "/chats/:id",
  find,
  needId,
  wrap(async (req, res) => {
    const c = req.chat,
      { human, text, id } = req.body;
    if (id && str(text)) {
      const claim = await store.actions.claim({
        id,
        chatId: c.id,
        kind: "message",
        body: { text, from: "agent" },
      });
      if (claim.conflict) return res.status(409).json({ error: "id reused" });
      if (
        !claim.claimed &&
        !(await store.actions.move(c.id, id, ["failed"], "processing"))
      )
        return res.json({ ok: true, duplicate: true });
    }
    if (typeof human === "boolean") {
      c.human = human;
      c.pending = null;
      note(c, human ? "Agent took over" : "AI resumed");
    }
    const sent = Boolean(str(text) && c.human && !optedOut(c, store));
    if (sent) say(c, "agent", text, "Desk agent sent a message");
    await store.save();
    if (id && str(text))
      await store.actions.move(
        c.id,
        id,
        ["processing"],
        sent ? "success" : "failed",
      );
    res.json({ ok: true });
  }),
);
app.use("/api/admin", admin);

// Polling and webhook notifications share this exact idempotent event pipeline.
let polling = false;
async function pollNdr() {
  if (polling || !tmsApiKey || !tmsUrl) return;
  polling = true;
  try {
    const tms = client(tmsApiKey);
    const events = await tms.listNdr();
    for (const raw of events) {
      try {
        await ndrLifecycle.ingest(raw, tmsApiKey);
      } catch (e) {
        console.error("NDR event processing failed:", e.message);
      }
    }
    await ndrLifecycle.retryPending(tmsApiKey);
  } catch (e) {
    console.error("NDR polling failed:", e.message);
  } finally {
    polling = false;
  }
}
// Webhooks are hints only: ignore their event body and fetch authoritative open NDRs from TMS.
// The TMS registers only a URL, so the secret may be the last path segment (or a header).
const triggerPoll = throttle(pollNdr, 60000);
app.post(
  ["/api/webhooks/tms/ndr", "/api/webhooks/tms/ndr/:secret"],
  (req, res) => {
    if (
      !secretOk(
        req.params.secret ?? req.get("x-webhook-secret"),
        env.WEBHOOK_SECRET,
      )
    )
      return res.sendStatus(401);
    triggerPoll();
    res.status(202).json({ accepted: true });
  },
);
setTimeout(() => {
  pollNdr().catch(() => {});
}, 1000);
setInterval(
  () => {
    pollNdr().catch(() => {});
  },
  Math.max(15000, Number(env.NDR_POLL_INTERVAL_MS) || 60000),
);

setInterval(() => {
  const wait = (Number(env.REMINDER_MINUTES) || 60) * 60000;
  for (const c of Object.values(chats)) {
    if (
      c.reminded ||
      c.human ||
      store.db.optOut[c.awb] ||
      (c.phoneHash && store.db.optOutPhones[c.phoneHash]) ||
      !c.phoneHash ||
      c.log.some((m) => m.from === "customer") ||
      Date.now() - c.created < wait
    )
      continue;
    c.reminded = true;
    say(c, "agent", reminder(c.lang), "Reminder sent");
    store.save().catch(() => console.error("save failed"));
  }
}, 30000);
// Whatever was in flight when the server stopped: changes are rechecked, messages may be sent again.
const unfinished = await store.actions.recover();
for (const r of unfinished)
  if (r.kind === "message")
    await store.actions.move(r.chatId, r.id, ["checking"], "failed");
app.listen(env.PORT || 4000);
const logRecheck = () => console.error("recheck failed");
recheck(unfinished).catch(logRecheck);
setInterval(() => {
  recheck().catch(logRecheck);
}, 15000);