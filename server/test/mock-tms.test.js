import test from "node:test";
import assert from "node:assert";
import { createMockTms } from "../src/mock-tms.js";

const send = (m, key, body = { mode: "prepaid" }) =>
  m.fetch("http://x/v1/shipments/A1/payment-mode", {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: JSON.stringify(body),
  });

test("same key applies once; a different payload is rejected", async () => {
  const m = createMockTms();
  assert.equal((await send(m, "k")).status, 200);
  assert.equal((await send(m, "k")).status, 200);
  assert.equal((await send(m, "k", { mode: "cod" })).status, 409);
  assert.equal(m.effects.length, 1);
});
test("lost response still applies once; timeout applies nothing", async () => {
  const m = createMockTms();
  m.faults.push("timeout", "lost");
  await assert.rejects(send(m, "k"));
  assert.equal(m.effects.length, 0);
  await assert.rejects(send(m, "k"));
  assert.equal((await send(m, "k")).status, 200);
  assert.equal(m.effects.length, 1);
});
test("error statuses apply nothing", async () => {
  const m = createMockTms();
  m.faults.push("400", "429", "500");
  for (const status of [400, 429, 500])
    assert.equal((await send(m, "k")).status, status);
  assert.equal(m.effects.length, 0);
});
