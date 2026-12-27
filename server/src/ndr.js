import { opening } from "./openers.js";
import { randomUUID, createHash } from "node:crypto";
const tenantOf = (key) =>
  key ? createHash("sha256").update(key).digest("hex").slice(0, 16) : undefined;
const sameTenant = (a, b) => !a || !b || a === b;
import { hashPhone } from "./phone.js";

// Pilot contract adapter. Keep all assumptions about the sandbox payload here.
export function parsePilotNdr(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new TypeError("NDR event must be an object");
  const { ndr_id, awb, reason_code, customer } = raw;
  if (typeof ndr_id !== "string" || !ndr_id.trim())
    throw new TypeError("ndr_id must be a non-empty string");
  if (typeof awb !== "string" || !awb.trim())
    throw new TypeError("awb must be a non-empty string");
  if (typeof reason_code !== "string" || !reason_code.trim())
    throw new TypeError("reason_code must be a non-empty string");
  if (!customer || typeof customer !== "object" || Array.isArray(customer))
    throw new TypeError("customer must be an object");
  const phone = customer.phone;
  if (phone != null && typeof phone !== "string" && typeof phone !== "number")
    throw new TypeError("customer.phone must be a string or number");
  return {
    ndrId: ndr_id.trim(),
    awb: awb.trim(),
    reasonCode: reason_code.trim(),
    phone: phone == null ? null : String(phone),
    raw,
  };
}

export function createNdrLifecycle({
  store,
  phoneHashKey,
  maxAttempts = 5,
  onConversation,
}) {
  const claims = new Set();
  let tail = Promise.resolve(); // one lifecycle operation at a time, so polling and routes cannot race
  const serial = (fn) => {
    const run = tail.then(fn);
    tail = run.catch(() => {});
    return run;
  };
  async function ingestNow(raw, tmsKey) {
    const event = parsePilotNdr(raw);
    const phoneHash = hashPhone(event.phone, phoneHashKey);
    const tenant = tenantOf(tmsKey);
    const seen = store.db.ndrEvents?.[event.ndrId];
    const id =
      seen && !sameTenant(seen.tenant, tenant)
        ? `${tenant}:${event.ndrId}`
        : event.ndrId;
    if (claims.has(id) || store.db.ndrEvents?.[id])
      return { id, duplicate: true, status: store.db.ndrEvents?.[id]?.status };
    claims.add(id);
    try {
      await store.transaction((db) => {
        db.ndrEvents ??= {};
        if (db.ndrEvents[id]) return;
        db.ndrEvents[id] = {
          tenant,
          lang:
            raw.customer?.preferred_language ??
            raw.customer?.language ??
            raw.language,
          city: raw.address?.city,
          customer_name: raw.customer?.name,
          ndr_id: event.ndrId,
          awb: event.awb,
          reason_code: event.reasonCode,
          phone_hash: phoneHash,
          status: "pending",
          attempts: 0,
          created_at: Date.now(),
          last_error: null,
        };
      });
    } catch (e) {
      claims.delete(id);
      throw e;
    }
    const result = await processOne(id, tmsKey);
    return { id, duplicate: false, ...result };
  }

  async function processOne(ndrId, tmsKey) {
    const current = store.db.ndrEvents?.[ndrId];
    if (!current || current.status !== "pending")
      return { status: current?.status ?? "missing" };
    const phoneHash = current.phone_hash ?? null;
    const optedOut = Boolean(
      store.db.optOut[current.awb] ||
      (phoneHash && store.db.optOutPhones[phoneHash]),
    );
    if (optedOut || !phoneHash) {
      const status = optedOut ? "suppressed" : "needs_desk";
      await store.transaction((db) => {
        // Upgrade legacy AWB-only opt-outs to customer-wide suppression when a phone is known.
        if (db.optOut[current.awb] && phoneHash)
          db.optOutPhones[phoneHash] = true;
        db.ndrEvents[ndrId].status = status;
        db.ndrEvents[ndrId].last_error = optedOut
          ? "customer opted out"
          : "missing or invalid phone";
      });
      return { status };
    }
    try {
      const conversation = {
        id: randomUUID(),
        tenant: current.tenant,
        lang: current.lang,
        city: current.city,
        name: current.customer_name, // only used to mask model prompts
        awb: current.awb,
        reason: current.reason_code,
        phoneHash,
        human: false,
        pending: null,
        log: [
          {
            from: "agent",
            text: opening(current.reason_code, current.lang),
            at: Date.now(),
          },
        ],
        tl: [{ at: Date.now(), event: "Customer contacted" }],
        created: Date.now(),
      };
      // Conversation + opening log + contacted state commit as one durable snapshot.
      let target; // decided once: mutate runs on the draft and again on live state
      await store.transaction((db) => {
        const e = db.ndrEvents[ndrId];
        if (!e || e.status !== "pending") return;
        target ??= activeChat(db, current)?.id ?? conversation.id;
        if (target === conversation.id) db.chats[target] = conversation;
        e.status = "contacted";
        e.conversation_id = target;
        e.contacted_at = Date.now();
        e.last_error = null;
      });
      const committed = store.db.ndrEvents[ndrId];
      if (
        committed?.status === "contacted" &&
        committed.conversation_id === conversation.id
      ) {
        await onConversation?.(conversation, tmsKey);
        return { status: "contacted", conversation };
      }
      return { status: committed?.status ?? "pending" };
    } catch (error) {
      const latest = store.db.ndrEvents[ndrId];
      if (latest?.status === "pending") {
        await store
          .transaction((db) => {
            const e = db.ndrEvents[ndrId];
            e.attempts = (e.attempts ?? 0) + 1;
            e.last_error = String(error?.message ?? "processing failed").slice(
              0,
              300,
            );
            if (e.attempts >= maxAttempts) e.status = "needs_desk";
          })
          .catch(() => {});
      }
      throw error;
    }
  }

  const activeChat = (db, e) =>
    Object.values(db.chats).find(
      (c) =>
        c.awb === e.awb &&
        !c.resolvedAt &&
        c.log.length &&
        sameTenant(c.tenant, e.tenant),
    );

  // Used by the eval and console routes: always returns the shipment's one conversation.
  async function openNow(raw, tmsKey) {
    const { id } = await ingestNow(raw, tmsKey);
    let event = store.db.ndrEvents[id];
    if (event.status === "pending") {
      await processOne(id, tmsKey);
      event = store.db.ndrEvents[id];
    }
    let chatId = event.conversation_id ?? activeChat(store.db, event)?.id;
    if (!chatId) {
      // suppressed or needs_desk: a silent desk conversation, no message sent
      chatId = randomUUID();
      const chat = {
        id: chatId,
        tenant: event.tenant,
        awb: event.awb,
        reason: event.reason_code,
        phoneHash: event.phone_hash,
        human: true,
        pending: null,
        log: [],
        tl: [{ at: Date.now(), event: event.last_error ?? event.status }],
        created: Date.now(),
      };
      await store.transaction((db) => {
        db.chats[chatId] = chat;
        db.ndrEvents[id].conversation_id = chatId;
      });
    }
    return store.db.chats[chatId];
  }

  async function retryPendingNow(tmsKey) {
    const ids = Object.entries(store.db.ndrEvents ?? {})
      .filter(
        ([, e]) =>
          e.status === "pending" && sameTenant(e.tenant, tenantOf(tmsKey)),
      )
      .map(([id]) => id);
    const results = [];
    for (const id of ids) {
      try {
        results.push({ ndr_id: id, ...(await processOne(id, tmsKey)) });
      } catch (error) {
        results.push({ ndr_id: id, status: "pending", error: error.message });
      }
    }
    return results;
  }
  return {
    ingest: (raw, key) => serial(() => ingestNow(raw, key)),
    open: (raw, key) => serial(() => openNow(raw, key)),
    retryPending: (key) => serial(() => retryPendingNow(key)),
    claims,
  };
}