import test from "node:test";
import assert from "node:assert/strict";
import { mask } from "../src/llm.js";
import { reply } from "../src/agent.js";

test("customer names are masked before reaching a model", () => {
  assert.equal(
    mask("Ravi Kumar here, what about my order", "Ravi Kumar"),
    "[name] [name] here, what about my order",
  );
  for (const t of [
    "my name is Sana Khan",
    "This is Arjun",
    "Mr. Sharma will collect",
    "mera naam Imran",
    "मेरा नाम सीमा",
    "give it to Ramesh",
  ])
    assert.doesNotMatch(mask(t), /Sana|Khan|Arjun|Sharma|Imran|सीमा|Ramesh/, t);
  assert.equal(
    mask("this is wrong, deliver tomorrow"),
    "this is wrong, deliver tomorrow",
  );
});

const run = async (turns, write) => {
  const c = {
    awb: "A",
    lang: "en",
    tl: [],
    log: [],
    pending: null,
    human: false,
  };
  const store = { db: { optOut: {}, optOutPhones: {} }, save: async () => {} };
  for (const t of turns)
    await reply(c, t, { write, request: async () => ({}) }, store);
  return c.tl.map((e) => e.event);
};

test("timeline records failed and unconfirmed writes and opt-out", async () => {
  const fail = (status) => async () => {
    throw Object.assign(
      new Error("x"),
      status ? { status } : { unknown: true },
    );
  };
  assert.ok(
    (await run(["cancel it", "yes"], fail(422))).includes(
      "TMS write failed: rto (TMS 422)",
    ),
  );
  assert.ok(
    (await run(["cancel it", "yes"], fail())).includes(
      "TMS write unconfirmed: rto",
    ),
  );
  const events = await run(["STOP"], async () => ({}));
  assert.ok(events.includes("Customer opted out"));
  assert.ok(events.includes("TMS accepted: opt-out"));
});
