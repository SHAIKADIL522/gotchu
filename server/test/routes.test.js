import test from "node:test";
import assert from "node:assert";
import { createStore } from "../src/store.js";
import { createNdrLifecycle } from "../src/ndr.js";
import { secretOk, throttle } from "../src/webhook.js";

const ndr = (id, phone = "9000000000") => ({
  ndr_id: id,
  awb: "A1",
  reason_code: "ADDRESS_ISSUE",
  customer: { phone },
});
const make = async () => {
  const store = await createStore();
  return {
    store,
    life: createNdrLifecycle({ store, phoneHashKey: "k".repeat(32) }),
  };
};

test("simultaneous poll, eval and console share one conversation", async () => {
  const { store, life } = await make();
  const [, a, b] = await Promise.all([
    life.ingest(ndr("N1"), "key"),
    life.open(ndr("N1"), "key"),
    life.open(ndr("N2"), "key"),
  ]);
  assert.equal(a.id, b.id);
  assert.equal(Object.keys(store.db.chats).length, 1);
});
test("another tenant does not receive the conversation", async () => {
  const { life } = await make();
  assert.notEqual(
    (await life.open(ndr("N1"), "one")).id,
    (await life.open(ndr("N1"), "two")).id,
  );
});
test("blocked event gets one silent desk conversation", async () => {
  const { life } = await make();
  const a = await life.open(ndr("N1", "bad"), "key"),
    b = await life.open(ndr("N1", "bad"), "key");
  assert.equal(a.id, b.id);
  assert.equal(a.log.length, 0);
});
test("webhook secret and throttling", async () => {
  assert.equal(secretOk("x".repeat(20), "x".repeat(20)), true);
  assert.equal(secretOk("wrong", "x".repeat(20)), false);
  assert.equal(secretOk("", ""), false);
  let runs = 0;
  const hit = throttle(() => runs++, 1000);
  hit();
  hit();
  hit();
  await new Promise((r) => setTimeout(r, 20));
  hit();
  assert.equal(runs, 1);
  setImmediate(() => {});
});
