// Offline eval: supplied 300 conversations, mock TMS, fixed clock, AI providers disabled.
import fs from "node:fs";
import { reply } from "../src/agent.js";
delete process.env.GEMINI_API_KEY;
delete process.env.GROQ_API_KEY;
const NOW = Date.parse("2026-12-22T06:00:00Z");
Date.now = () => NOW; // a Tuesday
const day = (n) =>
  new Date(NOW + 19800000 + n * 86400000).toISOString().slice(0, 10);
const rows = fs
  .readFileSync(new URL("sample_conversations.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map(JSON.parse);
const ACT = {
  reattempt: "reattempt",
  address_update: "address",
  rto: "rto",
  prepaid: "payment-mode",
  opt_out: "opt-out",
};
const out = [];
for (const r of rows) {
  const writes = [],
    g = r.gold;
  const tms = {
    write: async (_, action, body) => writes.push({ action, body }),
    request: async () => ({ serviceable: true }),
  };
  const store = { db: { optOut: {}, optOutPhones: {} }, save: async () => {} };
  const c = {
    awb: r.conversation_id,
    reason: r.reason_code,
    lang: r.language,
    pending: null,
    human: false,
    tl: [],
    log: [],
  };
  for (const text of r.customer_turns) await reply(c, text, tms, store);
  const want = ACT[g.action],
    w = writes.find((x) => x.action === want);
  let pass = want ? Boolean(w) && writes.length === 1 : writes.length === 0;
  if (pass && g.action === "reattempt")
    pass = w.body.date === day(g.day_offset) && w.body.slot === g.slot;
  if (pass && g.action === "address_update")
    pass =
      w.body.pincode === g.pincode &&
      w.body.line1 === g.line1 &&
      w.body.landmark.includes(g.landmark);
  out.push({
    id: r.conversation_id,
    lang: r.language,
    expected: g.action,
    actual: writes.map((x) => x.action).join("+") || "none",
    pass,
    turns: r.customer_turns,
  });
}
const rate = (l) => `${l.filter((x) => x.pass).length}/${l.length}`;
const group = (key) =>
  Object.fromEntries(
    [...new Set(out.map(key))].map((k) => [
      k,
      rate(out.filter((x) => key(x) === k)),
    ]),
  );
console.log("Rule-based baseline, AI disabled. Overall", rate(out));
console.log(
  "needs a TMS write:",
  rate(out.filter((x) => ACT[x.expected])),
  "| expects no write:",
  rate(out.filter((x) => !ACT[x.expected])),
);
console.log(
  "by action",
  group((x) => x.expected),
);
console.log(
  "by language",
  group((x) => x.lang),
);
console.log(
  "wrong writes:",
  out.filter((x) => !x.pass && x.actual !== "none").length,
);
fs.writeFileSync(
  new URL("results.json", import.meta.url),
  JSON.stringify(out, null, 1),
);
