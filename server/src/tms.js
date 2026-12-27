import { randomUUID, createHash } from "node:crypto";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hash = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);

export function createTms({
  baseUrl,
  apiKey,
  store,
  fetchFn = fetch,
  wait = sleep,
  limit = 30,
}) {
  const sent = [];
  // Background listing keeps a third of the limit free for customer requests.
  async function slot(background) {
    const cap = background ? limit - Math.floor(limit / 3) : limit;
    for (;;) {
      const now = Date.now();
      while (sent.length && now - sent[0] >= 60000) sent.shift();
      if (sent.length < cap) return sent.push(now);
      await wait(60000 - (now - sent[sent.length - cap]));
    }
  }
  async function request(
    method,
    path,
    body,
    idemKey,
    tries = 5,
    stop,
    background,
  ) {
    for (let i = 1; ; i++) {
      await slot(background);
      if (stop?.())
        throw Object.assign(new Error("stopped"), {
          stopped: true,
          sent: i > 1,
        });
      let res, data;
      try {
        res = await fetchFn(baseUrl + path, {
          method,
          signal: AbortSignal.timeout(10000),
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            ...(idemKey && { "Idempotency-Key": idemKey }),
          },
          body: body && JSON.stringify(body),
        });
        if (res.ok) data = await res.json();
      } catch {
        res = undefined;
      } // network error, timeout or lost response
      if (data !== undefined) return data;
      const status = res?.status;
      if (status && status < 500 && status !== 429 && !res.ok)
        throw Object.assign(new Error(`TMS ${status}`), { status });
      if (i >= tries)
        throw Object.assign(new Error("TMS outcome unknown"), {
          unknown: true,
        });
      const after = Number(res?.headers.get("retry-after"));
      await wait(after ? after * 1000 : 300 * 2 ** i + Math.random() * 300);
    }
  }
  // Confirmed changes pass their own action's key. Without one (opt-out), same request = same key.
  async function write(awb, action, body, { key, stop } = {}) {
    if (!key) {
      const id = hash([apiKey, awb, action, JSON.stringify(body)].join("|"));
      key = store.db.keys[id] ??= randomUUID();
      await store.save(); // saved BEFORE the first send
    }
    return request(
      "POST",
      `/v1/shipments/${encodeURIComponent(awb)}/${action}`,
      body,
      key,
      5,
      stop,
    );
  }
  async function listNdr() {
    const all = [];
    for (let page = 1; page; ) {
      const r = await request(
        "GET",
        `/v1/ndr?status=open&page=${page}&per_page=50`,
        undefined,
        undefined,
        5,
        undefined,
        true,
      );
      all.push(...(r.data ?? r.items ?? r.results ?? []));
      page = r.next_page;
    }
    return all;
  }
  return {
    request,
    write,
    listNdr,
    getNdr: (awb) => request("GET", `/v1/ndr?awb=${encodeURIComponent(awb)}`),
  };
}