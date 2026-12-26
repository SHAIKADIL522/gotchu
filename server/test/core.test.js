import test from "node:test";
import assert from "node:assert";
import { createTms } from "../src/tms.js";
import { createStore } from "../src/store.js";
import { parse } from "../src/agent.js";

test("lost response reuses the idempotency key", async () => {
  const keys = [];
  const fetchFn = async (_, o) => {
    keys.push(o.headers["Idempotency-Key"]);
    if (keys.length === 1) throw new Error("lost");
    return new Response('{"ok":true}');
  };
  const tms = createTms({
    baseUrl: "http://x",
    apiKey: "k",
    store: await createStore(),
    fetchFn,
    wait: async () => {},
  });
  await tms.write("A1", "reattempt", { date: "2026-12-23", slot: "morning" });
  assert.equal(keys.length, 2);
  assert.equal(keys[0], keys[1]);
});
test("no Sunday bookings", () => {
  const sat = new Date("2026-12-26T10:00:00Z");
  assert.equal(parse("tomorrow morning", sat).intent, "badDay");
});

test("PII masking, provider fallback, strict confirm", async () => {
  const { mask, classify } = await import("../src/llm.js");
  assert.equal(mask("call 9876543210"), "call [number]");
  assert.equal(mask("flat 4, MG road"), null);
  const out = await classify(
    "kal aana",
    ["2026-12-23"],
    [
      async () => {
        throw 0;
      },
      async () =>
        '{"intent":"slot","lang":"hinglish","date":"2026-12-23","slot":"morning"}',
    ],
  );
  assert.equal(out.body.date, "2026-12-23");
  assert.notEqual(parse("ok but not tomorrow").intent, "yes");
});

test("phone opt-out identifiers use stable keyed HMACs, not plain hashes", async () => {
  const { normalizePhone, hashPhone } = await import("../src/phone.js");
  const key = "a".repeat(64);
  assert.equal(normalizePhone("09000000000"), "+919000000000");
  assert.equal(normalizePhone("+91 90000-00000"), "+919000000000");
  assert.equal(hashPhone("9000000000", key), hashPhone("+91 90000 00000", key));
  assert.notEqual(
    hashPhone("9000000000", key),
    hashPhone("9000000000", "b".repeat(64)),
  );
  assert.equal(hashPhone("not-a-phone", key), null);
  assert.equal(hashPhone("9000000000", ""), null);
});

test("STOP persists customer-wide suppression and still acknowledges", async () => {
  const { reply } = await import("../src/agent.js");
  const { hashPhone } = await import("../src/phone.js");
  const phoneHash = hashPhone("9000000000", "a".repeat(64));
  const store = { db: { optOut: {}, optOutPhones: {} }, save: async () => {} };
  const calls = [];
  const tms = { write: async (...args) => calls.push(args) };
  const c = {
    awb: "AWB-1",
    phoneHash,
    lang: "en",
    pending: null,
    human: false,
  };
  const out = await reply(c, "STOP", tms, store);
  assert.equal(typeof out, "string");
  assert.equal(store.db.optOut["AWB-1"], true);
  assert.equal(store.db.optOutPhones[phoneHash], true);
  assert.equal(calls.length, 1);
  const second = {
    awb: "AWB-2",
    phoneHash,
    lang: "en",
    pending: null,
    human: false,
  };
  const suppressed = await reply(second, "hello", tms, store);
  assert.match(suppressed, /stop|opted out|opt out/i);
});

import { createNdrLifecycle, parsePilotNdr } from "../src/ndr.js";
import { hashPhone } from "../src/phone.js";

const pilotEvent = (overrides = {}) => ({
  ndr_id: "NDR-TEST-1",
  awb: "AWB-TEST-1",
  reason_code: "CUSTOMER_NOT_REACHABLE",
  customer: { phone: "9000000000" },
  ...overrides,
});

function memoryStore(initial = {}) {
  const db = { keys: {}, optOut: {}, optOutPhones: {}, chats: {}, ...initial };
  let failNext = 0;
  return {
    db,
    fail(count = 1) {
      failNext = count;
    },
    async transaction(mutator) {
      const draft = structuredClone(db);
      await mutator(draft);
      if (failNext) {
        failNext--;
        throw new Error("simulated persistence failure");
      }
      for (const k of Object.keys(db)) delete db[k];
      Object.assign(db, draft);
    },
    async save() {},
  };
}

test("pilot parser validates fields and preserves pilot types", () => {
  const parsed = parsePilotNdr({
    ...pilotEvent(),
    cod_amount: 399,
    attempt_no: 2,
  });
  assert.equal(parsed.ndrId, "NDR-TEST-1");
  assert.equal(parsed.awb, "AWB-TEST-1");
  assert.equal(parsed.reasonCode, "CUSTOMER_NOT_REACHABLE");
  assert.equal(parsed.phone, "9000000000");
  assert.throws(() => parsePilotNdr({ ...pilotEvent(), ndr_id: 7 }), /ndr_id/);
  assert.throws(
    () => parsePilotNdr({ ...pilotEvent(), customer: { phone: {} } }),
    /customer.phone/,
  );
});

test("event creates conversation, opening message and contacted state in one transaction", async () => {
  const store = memoryStore();
  const life = createNdrLifecycle({ store, phoneHashKey: "x".repeat(32) });
  const out = await life.ingest(pilotEvent());
  assert.equal(out.status, "contacted");
  const event = store.db.ndrEvents["NDR-TEST-1"];
  const chat = store.db.chats[event.conversation_id];
  assert.equal(event.status, "contacted");
  assert.equal(Object.hasOwn(event, "customer_phone"), false);
  assert.equal(event.phone_hash.length, 64);
  assert.equal(chat.log.length, 1);
  assert.match(chat.log[0].text, /could not deliver/);
});

test("duplicate event is not contacted twice", async () => {
  const store = memoryStore();
  const life = createNdrLifecycle({ store, phoneHashKey: "x".repeat(32) });
  await life.ingest(pilotEvent());
  const second = await life.ingest(pilotEvent());
  assert.equal(second.duplicate, true);
  assert.equal(Object.keys(store.db.chats).length, 1);
});

test("failed pending save removes memory event and releases claim for next poll", async () => {
  const store = memoryStore();
  store.fail();
  const life = createNdrLifecycle({ store, phoneHashKey: "x".repeat(32) });
  await assert.rejects(life.ingest(pilotEvent()), /simulated/);
  assert.equal(store.db.ndrEvents, undefined);
  assert.equal(life.claims.has("NDR-TEST-1"), false);
  assert.equal((await life.ingest(pilotEvent())).status, "contacted");
});

test("failed contacted save leaves event pending and no conversation; retry recovers", async () => {
  const store = memoryStore();
  // First transaction persists pending; second transaction (contacted) fails.
  const original = store.transaction.bind(store);
  let calls = 0;
  store.transaction = async (fn) => {
    calls++;
    if (calls === 2) store.fail();
    return original(fn);
  };
  const life = createNdrLifecycle({ store, phoneHashKey: "x".repeat(32) });
  await assert.rejects(life.ingest(pilotEvent()), /simulated/);
  assert.equal(store.db.ndrEvents["NDR-TEST-1"].status, "pending");
  assert.equal(Object.keys(store.db.chats).length, 0);
  await life.retryPending();
  assert.equal(store.db.ndrEvents["NDR-TEST-1"].status, "contacted");
  assert.equal(Object.keys(store.db.chats).length, 1);
});

test("opted-out event is suppressed and invalid phone goes to desk", async () => {
  const { hashPhone } = await import("../src/phone.js");
  const hash = hashPhone("9000000000", "x".repeat(32));
  const store = memoryStore({ optOutPhones: { [hash]: true } });
  const life = createNdrLifecycle({ store, phoneHashKey: "x".repeat(32) });
  assert.equal((await life.ingest(pilotEvent())).status, "suppressed");
  assert.equal(
    (
      await life.ingest(
        pilotEvent({ ndr_id: "NDR-BAD", customer: { phone: "bad" } }),
      )
    ).status,
    "needs_desk",
  );
  assert.equal(Object.keys(store.db.chats).length, 0);
});

test("five failed pending attempts move event to needs_desk", async () => {
  const store = memoryStore();
  const life = createNdrLifecycle({
    store,
    phoneHashKey: "x".repeat(32),
    maxAttempts: 5,
  });
  await store.transaction((db) => {
    db.ndrEvents = {
      "NDR-RETRY": {
        ndr_id: "NDR-RETRY",
        awb: "A",
        reason_code: "X",
        phone_hash: hashPhone("9000000000", "x".repeat(32)),
        status: "pending",
        attempts: 0,
      },
    };
  });
  for (let i = 0; i < 5; i++) {
    store.fail();
    await life.retryPending();
  }
  assert.equal(store.db.ndrEvents["NDR-RETRY"].attempts, 5);
  assert.equal(store.db.ndrEvents["NDR-RETRY"].status, "needs_desk");
});

test("store transaction rolls back memory on disk failure and later save is reloadable", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const dir = path.join(
    os.tmpdir(),
    `gotchu-store-${Date.now()}-${Math.random()}`,
  );
  const file = path.join(dir, "state.json");
  const store = await createStore(file);
  await assert.rejects(
    store.transaction((db) => {
      db.ndrEvents = { X: { status: "pending" } };
    }),
    /ENOENT/,
  );
  assert.equal(store.db.ndrEvents, undefined);
  fs.mkdirSync(dir, { recursive: true });
  await store.transaction((db) => {
    db.ndrEvents = { X: { status: "pending" } };
  });
  const restarted = await createStore(file);
  assert.equal(restarted.db.ndrEvents.X.status, "pending");
  fs.rmSync(dir, { recursive: true, force: true });
});

test("pending events survive lifecycle recreation and recover after restart", async () => {
  const store = memoryStore();
  await store.transaction((db) => {
    db.ndrEvents = {
      "NDR-RESTART": {
        ndr_id: "NDR-RESTART",
        awb: "AWB-R",
        reason_code: "CUSTOMER_NOT_REACHABLE",
        phone_hash: hashPhone("9000000000", "x".repeat(32)),
        status: "pending",
        attempts: 0,
      },
    };
  });
  const restartedLifecycle = createNdrLifecycle({
    store,
    phoneHashKey: "x".repeat(32),
  });
  const result = await restartedLifecycle.retryPending();
  assert.equal(result[0].status, "contacted");
  assert.equal(Object.keys(store.db.chats).length, 1);
});

test("changes made during a transaction write survive the commit", async () => {
  const { createStore } = await import("../src/store.js");
  const s = await createStore();
  s.db.chats.a = { log: [] };
  const held = s.db.chats.a;
  await s.transaction((db) => {
    if (db !== s.db) {
      s.db.optOutPhones.h = true;
      if (!held.log.length) held.log.push("STOP");
    }
    db.marker = true;
  });
  assert.equal(s.db.optOutPhones.h, true);
  assert.equal(s.db.chats.a, held);
  assert.equal(held.log.length, 1);
  assert.equal(s.db.marker, true);
});
