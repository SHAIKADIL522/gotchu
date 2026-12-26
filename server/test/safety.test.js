import test from "node:test";
import assert from "node:assert";
import { reply, parseAddress, parse } from "../src/agent.js";

async function run(turns, extra = {}) {
  const writes = [],
    said = [];
  const tms = {
    write: async (_, action, body) => writes.push({ action, body }),
    request: async () => ({ serviceable: true }),
  };
  const store = { db: { optOut: {}, optOutPhones: {} }, save: async () => {} };
  const c = {
    awb: "A",
    pending: null,
    human: false,
    tl: [],
    log: [],
    ...extra,
  };
  for (const t of turns) said.push(await reply(c, t, tms, store));
  return { actions: writes.map((w) => w.action), writes, said };
}
test("return needs confirmation and runs once", async () => {
  assert.deepEqual((await run(["cancel it"])).actions, []);
  assert.deepEqual((await run(["cancel it", "yes", "yes"])).actions, ["rto"]);
});
test("STOP and takeover block actions", async () => {
  assert.deepEqual((await run(["STOP", "cancel it", "yes"])).actions, [
    "opt-out",
  ]);
  assert.deepEqual(
    (await run(["cancel it", "yes"], { human: true })).actions,
    [],
  );
});
test("pincode is never guessed from another number", async () => {
  assert.equal(
    parseAddress("12 Main, near temple, pincode 500001, order 998877").pincode,
    "500001",
  );
  assert.equal(
    parseAddress("12 Main, near temple, 500001, order 998877").pincode,
    undefined,
  );
});
test("missing pincode is asked for, then the address is shown for confirmation", async () => {
  const r = await run(["12 Main, landmark SBI ATM", "400021", "yes"]);
  assert.ok(r.said[1].includes("12 Main, SBI ATM, 400021"));
  assert.deepEqual(r.actions, ["address"]);
});
test("Tamil pay online", () =>
  assert.equal(parse("ஆன்லைனில் செலுத்தலாமா?").intent, "prepaid"));
