// M2 check against the TMS sandbox.
//   node --env-file=.env scripts/m2-check.mjs                 read only
//   node --env-file=.env scripts/m2-check.mjs AWB 2026-12-28  ALSO writes one re-attempt
import { createTms } from "../src/tms.js";

const { TMS_URL, TMS_API_KEY } = process.env;
if (!TMS_URL || !TMS_API_KEY) throw new Error("Set TMS_URL and TMS_API_KEY");
const [awb, date] = process.argv.slice(2);

let calls = 0,
  limited = 0,
  dropNext = false;
const keys = [];
const fetchFn = async (url, options) => {
  calls++;
  if (options.method === "POST") keys.push(options.headers["Idempotency-Key"]);
  const res = await fetch(url, options);
  if (res.status === 429) limited++;
  if (dropNext) {
    dropNext = false;
    console.log(
      `  sent (HTTP ${res.status}), now pretending the response was lost`,
    );
    throw new Error("lost response");
  }
  return res;
};
const tms = createTms({
  baseUrl: TMS_URL,
  apiKey: TMS_API_KEY,
  fetchFn,
  store: { db: { keys: {} }, save: async () => {} },
});

console.log("1. Pagination (slow on purpose: stays under the rate limit)");
const started = Date.now();
const all = await tms.listNdr();
const unique = new Set(all.map((x) => x.awb)).size;
console.log(
  `  rows ${all.length}, unique AWBs ${unique}, requests ${calls}, 429s ${limited}, ${Math.round((Date.now() - started) / 1000)} s`,
);

console.log("2. Lookup of one AWB from the LAST page");
const last = all.at(-1)?.awb;
const r = await tms.getNdr(last);
const found = (r.data ?? r.items ?? [r]).some((x) => x?.awb === last);
console.log(
  `  ${found ? "PASS" : "FAIL: ?awb= filter not honoured"} (${last})`,
);

if (awb && date) {
  console.log("3. Write with a lost response");
  const key = crypto.randomUUID();
  const body = { date, slot: "evening" };
  dropNext = true;
  const first = await tms.write(awb, "reattempt", body, { key });
  console.log(
    `  attempts ${keys.length}, same key each time: ${new Set(keys).size === 1}`,
  );
  console.log("  retry answer :", JSON.stringify(first));
  const again = await tms.write(awb, "reattempt", body, { key });
  console.log("  replay answer:", JSON.stringify(again));
  console.log(
    "  Now check in the TMS that this AWB has exactly ONE re-attempt.",
  );
}
