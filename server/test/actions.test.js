// End-to-end action safety against the real app.
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mockTms } from "../src/mock-tms.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gotchu-app-"));
fs.mkdirSync(path.join(dir, "data"));
// A change that was in flight when the server stopped.
const at = Date.now();
fs.writeFileSync(
  path.join(dir, "data/store.json"),
  JSON.stringify({
    chats: {
      seed: {
        id: "seed",
        awb: "SEED1",
        reason: "COD_NOT_READY",
        pending: null,
        human: false,
        log: [],
        tl: [],
        created: at,
      },
    },
    actions: {
      seed: {
        a1: {
          id: "a1",
          chatId: "seed",
          kind: "payment-mode",
          body: { mode: "prepaid" },
          state: "processing",
          tmsKey: "restart-key",
          result: null,
          createdAt: at,
          updatedAt: at,
        },
      },
    },
  }),
);
process.chdir(dir);
const port = 4300 + (process.pid % 500),
  base = `http://127.0.0.1:${port}`;
Object.assign(process.env, {
  PORT: String(port),
  MOCK_TMS: "true",
  DEMO_MODE: "false",
  PHONE_HASH_KEY: "k".repeat(32),
  ADMIN_TOKEN: "admin",
});
for (const k of [
  "DATABASE_URL",
  "GEMINI_API_KEY",
  "GROQ_API_KEY",
  "TMS_API_KEY",
  "TMS_URL",
])
  delete process.env[k];
await import("../src/app.js");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (url, body) => {
  const r = await fetch(base + url, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer admin",
      "Content-Type": "application/json",
    },
    body: body && JSON.stringify(body),
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
let n = 0;
async function newChat() {
  const awb = `T-${++n}`;
  await call("/api/admin/mock-ndr", {
    ndr_id: `N-${awb}`,
    awb,
    reason_code: "COD_NOT_READY",
    phone: String(9100000000 + n),
  });
  const { body } = await call("/api/admin/chats");
  return body.chats.find((c) => c.awb === awb).id;
}
const say = (chat, id, text) => call(`/api/chat/${chat}`, { id, text });
const state = async (chat, id) =>
  (await call(`/api/chat/${chat}/actions/${id}`)).body.state;
const writes = (awbAction) =>
  mockTms.effects.filter((e) => e.action === awbAction);
async function propose(chat, id = `p${++n}`) {
  const { body } = await say(chat, id, "prepaid");
  return body.actionId;
}
test.beforeEach(() => mockTms.reset());

test("restart: in-flight change is resent with its stored key", async () => {
  for (let i = 0; i < 30 && (await state("seed", "a1")) !== "success"; i++)
    await sleep(100);
  assert.equal(await state("seed", "a1"), "success");
});
test("10 presses of one message are stored once", async () => {
  const chat = await newChat();
  await Promise.all(
    Array.from({ length: 10 }, () => say(chat, "same-id", "hello")),
  );
  const { body } = await call(`/api/chat/${chat}`);
  assert.equal(body.log.filter((m) => m.from === "customer").length, 1);
});
test("STOP during checking is accepted", async () => {
  const chat = await newChat(),
    actionId = await propose(chat);
  mockTms.faults.push("timeout", "timeout", "timeout", "timeout", "timeout");
  await say(chat, "y", "yes");
  const r = await say(chat, "s", "STOP");
  assert.equal(r.status, 200);
  assert.equal(r.body.messages.length, 1);
  assert.equal(await state(chat, actionId), "checking");
});
test("same message ID with other text is rejected", async () => {
  const chat = await newChat();
  await say(chat, "x", "hello");
  assert.equal((await say(chat, "x", "different")).status, 409);
});
test("two tabs confirming one proposal give one effect", async () => {
  const chat = await newChat(),
    actionId = await propose(chat);
  await Promise.all([say(chat, "tab1", "yes"), say(chat, "tab2", "yes")]);
  assert.equal(writes("payment-mode").length, 1);
  assert.equal(await state(chat, actionId), "success");
});
test("lost response: one effect, success", async () => {
  const chat = await newChat(),
    actionId = await propose(chat);
  mockTms.faults.push("lost");
  await say(chat, "y", "yes");
  assert.equal(writes("payment-mode").length, 1);
  assert.equal(await state(chat, actionId), "success");
});
test("unknown outcome is checking, never failed", async () => {
  const chat = await newChat(),
    actionId = await propose(chat);
  mockTms.faults.push("timeout", "timeout", "timeout", "timeout", "timeout");
  await say(chat, "y", "yes");
  assert.equal(await state(chat, actionId), "checking");
});
test("rejected change can be retried with the same key", async () => {
  const chat = await newChat(),
    actionId = await propose(chat);
  mockTms.faults.push("400");
  await say(chat, "y", "yes");
  assert.equal(await state(chat, actionId), "failed");
  await call(`/api/chat/${chat}/actions/${actionId}/retry`, {});
  assert.equal(await state(chat, actionId), "success");
  assert.equal(new Set(mockTms.attempts.map((a) => a.key)).size, 1);
});
test("a deliberate repeat is a new action with a new key", async () => {
  const chat = await newChat();
  const first = await propose(chat);
  await say(chat, "y1", "yes");
  const second = await propose(chat);
  await say(chat, "y2", "yes");
  assert.ok(first && second && first !== second);
  assert.equal(new Set(writes("payment-mode").map((e) => e.key)).size, 2);
});
test("STOP does not wait behind a slow TMS call", async () => {
  const chat = await newChat();
  await propose(chat);
  let release;
  mockTms.faults.push({
    hold: new Promise((r) => {
      release = r;
    }),
  });
  const slow = say(chat, "y", "yes");
  await sleep(100);
  const stopped = await Promise.race([
    say(chat, "s", "STOP").then(() => true),
    sleep(2000).then(() => false),
  ]);
  release();
  await slow;
  assert.equal(stopped, true);
  const { body } = await call(`/api/chat/${chat}`);
  const after = body.log.slice(
    body.log.findIndex((m) => m.text === "STOP") + 1,
  );
  assert.equal(after.filter((m) => m.from === "agent").length, 1); // only the opt-out confirmation
});
test("STOP after a failed change blocks retry", async () => {
  const chat = await newChat(),
    actionId = await propose(chat);
  mockTms.faults.push("400");
  await say(chat, "y", "yes");
  assert.equal((await say(chat, "s", "STOP")).status, 200);
  assert.equal(
    (await call(`/api/chat/${chat}/actions/${actionId}/retry`, {})).status,
    409,
  );
  assert.equal(writes("payment-mode").length, 0);
});
test("rate limit returns 429 but never blocks STOP", async () => {
  const chat = await newChat();
  for (let i = 0; i < 30; i++) await say(chat, `r${i}`, "hello");
  assert.equal((await say(chat, "over", "hello")).status, 429);
  assert.equal((await say(chat, "halt", "STOP")).status, 200);
});
