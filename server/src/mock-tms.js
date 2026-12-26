// Demo only: synthetic shipments, no network. Response shapes are assumptions until checked against the sandbox.
const reasons = [
  "CUSTOMER_NOT_REACHABLE",
  "ADDRESS_ISSUE",
  "FUTURE_DELIVERY_REQUESTED",
  "CUSTOMER_REFUSED",
  "COD_NOT_READY",
];
const data = reasons.map((r, i) => ({
  ndr_id: `DEMO-${i + 1}`,
  awb: `DEMO00${i + 1}`,
  reason_code: r,
  customer: { phone: `900000000${i}` },
}));
const reply = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

// Writes are deduplicated by Idempotency-Key, as tests need. State is in memory and lost on restart.
// Faults apply to the next writes, in order:
//   'timeout' (nothing applied), 'lost' (applied, response lost), '400', '429', '500', { hold: promise }
export function createMockTms() {
  const done = new Map(),
    effects = [],
    faults = [],
    attempts = [];
  async function fetchFn(url, options = {}) {
    const u = new URL(url, "http://demo");
    if (options.method !== "POST") {
      const awb = u.searchParams.get("awb");
      return reply(
        u.pathname === "/v1/ndr"
          ? {
              data: awb ? data.filter((e) => e.awb === awb) : data,
              next_page: null,
            }
          : u.pathname.startsWith("/v1/pincodes/")
            ? { serviceable: !u.pathname.endsWith("999999") }
            : { ok: true },
      );
    }
    const key = options.headers?.["Idempotency-Key"];
    const print = `${u.pathname} ${options.body ?? ""}`;
    attempts.push({ key, print });
    const fault = faults.shift();
    if (fault === "timeout") throw new Error("mock timeout");
    if (fault === "400") return reply({ error: "rejected" }, 400);
    if (fault === "429")
      return reply({ error: "slow down" }, 429, { "retry-after": "1" });
    if (fault === "500") return reply({ error: "server" }, 500);
    if (fault?.hold) await fault.hold;
    const old = key && done.get(key);
    if (old && old.print !== print)
      return reply(
        { error: "idempotency key reused with a different payload" },
        409,
      );
    if (!old) {
      const [, , , awb, action] = u.pathname.split("/");
      effects.push({
        awb: decodeURIComponent(awb),
        action,
        body: JSON.parse(options.body ?? "null"),
        key,
      });
      if (key) done.set(key, { print });
    }
    if (fault === "lost") throw new Error("mock lost response");
    return reply({ ok: true });
  }
  const reset = () => {
    done.clear();
    effects.length = faults.length = attempts.length = 0;
  };
  return { fetch: fetchFn, effects, faults, attempts, reset };
}
export const mockTms = createMockTms();
export const mockFetch = mockTms.fetch;
