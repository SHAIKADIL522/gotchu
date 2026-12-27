import test from "node:test";
import assert from "node:assert/strict";
import { reply, parse, parseAddress } from "../src/agent.js";
import { createTms } from "../src/tms.js";

const NOW = new Date(Date.parse("2026-12-22T11:30:00Z")); // Tuesday, IST
const intent = (t) => parse(t, NOW).intent;
const talk = async (text) => {
  const writes = [];
  const c = {
    awb: "A",
    lang: "en",
    city: "Pune",
    tl: [],
    log: [],
    pending: null,
    human: false,
  };
  const store = { db: { optOut: {}, optOutPhones: {} }, save: async () => {} };
  const tms = {
    write: async (_, a) => writes.push(a),
    request: async () => ({ serviceable: true }),
  };
  return { out: await reply(c, text, tms, store), c, writes };
};

test("STOP only on a clear request", () => {
  for (const t of [
    "STOP",
    "stop.",
    "Stop please",
    "please stop messaging me",
    "band karo message",
    "unsubscribe",
    "stop bhejna band karo",
    "मैसेज बंद करो",
  ])
    assert.equal(intent(t), "stop", t);
  for (const t of [
    "Stop by tomorrow evening",
    "don't stop messaging me",
    "my stop is near the bus stop",
  ])
    assert.notEqual(intent(t), "stop", t);
});

test("negated phrases are not proposed", () => {
  for (const t of [
    "I can't do tomorrow evening",
    "kal shaam nahi ho payega",
    "do not switch to prepaid",
  ])
    assert.equal(intent(t), "unknown", t);
  assert.equal(
    intent("I will not pay online, send COD tomorrow evening"),
    "slot",
  );
  assert.equal(
    parse("Not today, tomorrow morning", NOW).body.date,
    "2026-12-23",
  );
  assert.equal(intent("Don't return it, deliver tomorrow morning"), "slot");
  assert.equal(intent("I don't want it"), "refuse");
});

test("common yes phrases", () => {
  for (const t of ["yes please deliver", "ji haan", "sure, go ahead"])
    assert.equal(intent(t), "yes", t);
});

test("addresses", () => {
  const a = parseAddress(
    "Flat 4, Rose Villa, opposite City Mall, Pune 411001",
    "Pune",
  );
  assert.deepEqual(
    [a.line1, a.landmark, a.pincode],
    ["Flat 4, Rose Villa", "City Mall", "411001"],
  );
  const b = parseAddress(
    "My new address is 12 MG Road near Metro station 560001",
    "Bengaluru",
  );
  assert.deepEqual(
    [b.line1, b.landmark, b.pincode],
    ["12 MG Road", "Metro station", "560001"],
  );
  assert.equal(parseAddress("I am near the gate", "Pune"), null);
});

test("pincode without landmark asks for the full address", async () => {
  const r = await talk("12 MG Road Pune 411001");
  assert.match(r.out, /landmark/i);
});

test("abuse closes politely and goes to the desk; refunds are not promised", async () => {
  const a = await talk("You people are useless idiots");
  assert.match(a.out, /sorry/i);
  assert.equal(a.c.human, true);
  const b = await talk("Give me a refund now");
  assert.match(b.out, /cannot offer/i);
  assert.deepEqual([...a.writes, ...b.writes], []);
  assert.notEqual(intent("Where is my Bewakoof order"), "abuse");
});

test("listing leaves rate-limit room for customers", async (t) => {
  let clock = 0;
  t.mock.method(Date, "now", () => clock);
  const waits = [];
  const fetchFn = async (u) => {
    const page = Number(new URL(u).searchParams.get("page"));
    return new Response(
      JSON.stringify(
        page
          ? { data: [], next_page: page < 41 ? page + 1 : null }
          : { ok: true },
      ),
    );
  };
  const tms = createTms({
    baseUrl: "http://x",
    apiKey: "k",
    store: { db: { keys: {} }, save: async () => {} },
    fetchFn,
    wait: () => new Promise((r) => waits.push(r)),
  });
  tms.listNdr();
  for (let i = 0; i < 2000 && !waits.length; i++)
    await new Promise(setImmediate);
  let done = false;
  tms.request("GET", "/v1/pincodes/560001").then(() => (done = true));
  for (let i = 0; i < 50; i++) await new Promise(setImmediate);
  assert.equal(done, true);
});

test("'the address is wrong' keeps line1 clean", () => {
  const a = parseAddress(
    "The address is wrong. It is Flat 302, Shanti Apartments, near SBI ATM, pincode 560038",
    "Bengaluru",
  );
  assert.equal(a.line1, "Flat 302, Shanti Apartments");
});
