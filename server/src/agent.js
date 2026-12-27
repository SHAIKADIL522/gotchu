import { classify } from "./llm.js";
import { T } from "./messages.js";
import { randomUUID } from "node:crypto";
import { perform, confirmation, optedOut as isOptedOut } from "./perform.js";
const IST = () => new Date(Date.now() + 19800000);
export function slotsFrom(now = IST()) {
  const days = [];
  for (let n = 0; n <= 3; n++) {
    const d = new Date(now.getTime() + n * 86400000);
    if (d.getUTCDay() !== 0) days.push(d.toISOString().slice(0, 10));
  }
  return days;
}
// Rule-based English baseline; the LLM will replace parse() only.
// Keyword baseline; the LLM only sees what this cannot classify.
const YES =
  /^(yes|yes please( deliver( it)?)?|yes go ahead|sure|sure go ahead|go ahead|confirm|ok|okay|ok done|haan|ji haan|haan ji|theek hai|yes correct|haan sahi( hai)?|हाँ|हां|(हाँ|हां) सही( है)?|ஆம்|ஆம் சரி)$/;
const NO_CANCEL =
  /don'?t cancel|cancel mat|mat cancel|रद्द मत|ரத்து செய்ய வேண்டாம்/;
const REFUSE =
  /never ordered|not order|cancel|don'?t want|order hi nahi|nahi chahiye|नहीं चाहिए|ऑर्डर ही नहीं|ऑर्डर नहीं किया|वापस ले|ரத்து|ஆர்டர் செய்யவில்லை|வேண்டாம்/;
const PREPAID = /prepaid|pay online|online pay|upi|pay now|ऑनलाइन|ஆன்லைன/;
// Opting out is permanent, so it needs a clear request: "Stop by tomorrow" is not one.
const STOP = [
  /^(please |pls )?stop( it| this| now| please| pls)?[\s.!]*$/,
  /^stop\s*[,.!]/,
  /\bstop (sending |these |the |your |all )*(me )?(messag|msg|sms|text|whatsapp|contacting|calling)/,
  /unsubscribe|opt[ -]?out/,
  /^stop\b.{0,20}\b(band|bhej)|bhejna band kar/,
  /(message|msg|sms|मैसेज|संदेश).{0,12}(\bband\b|\bmat\b|बंद|मत)/,
  /\bband kar\w*.{0,10}(message|msg)/,
  /செய்தி.{0,20}நிறுத்/,
];
const KEEP_GOING = /don'?t stop|do not stop/;
// A day, time or payment word inside a negated clause is never proposed.
const NEGATED =
  /\b(not|no|never|can'?t|cannot|won'?t|don'?t|nahi|nahin|mat)\b|नहीं|(^|\s)मत(\s|$)|இல்லை|முடியாது|வேண்டாம்/;
const CLAUSE = /[,.;!?।]+|\bbut\b|\blekin\b|\binstead\b/;
const ABUSE =
  /\b(idiots?|useless|stupid|nonsense|shut up|bakwas|bastards?|fuck\w*|scam(mers?)?)\b|बेवकूफ|बकवास|முட்டாள்/;
const REFUND =
  /\brefund|discount|coupon|cashback|money back|paise wapas|रिफंड|डिस्काउंट|ரீஃபண்ட்|தள்ளுபடி/;
const SLOTS = {
  morning: /morning|subah|सुबह|காலை/,
  afternoon: /afternoon|dopahar|दोपहर|மதியம்/,
  evening: /evening|shaa?m|शाम|மாலை/,
};
// Index matches getUTCDay(): 0 is Sunday.
const WEEKDAYS = [
  /sunday|itwa?r|raviwar|ravivar|रविवार|ஞாயிறு|ஞாயிற்று/,
  /monday|som[vw]a+r|सोमवार|திங்கள்|திங்கட்/,
  /tuesday|mangal[vw]a+r|मंगलवार|செவ்வாய்/,
  /wednesday|budh[vw]a+r|बुधवार|புதன்/,
  /thursday|guru[vw]a+r|गुरुवार|வியாழ/,
  /friday|shukra[vw]a+r|शुक्रवार|வெள்ளி/,
  /saturday|shani[vw]a+r|शनिवार|சனி/,
];
export function parse(text, now = IST()) {
  const t = text.trim().toLowerCase();
  if (!KEEP_GOING.test(t) && STOP.some((r) => r.test(t)))
    return { intent: "stop" };
  if (
    YES.test(
      t
        .replace(/[,.!।]+/g, " ")
        .replace(/\s+/g, " ")
        .trim(),
    )
  )
    return { intent: "yes" };
  if (NO_CANCEL.test(t)) return { intent: "unknown" };
  if (REFUSE.test(t)) return { intent: "refuse" };
  const other = ABUSE.test(t)
    ? "abuse"
    : REFUND.test(t)
      ? "refund"
      : "unknown";
  const said = t
    .split(CLAUSE)
    .filter((x) => !NEGATED.test(x))
    .join(" ");
  if (PREPAID.test(said)) return { intent: "prepaid" };
  const when = Object.keys(SLOTS).find((k) => SLOTS[k].test(said));
  const weekday = WEEKDAYS.findIndex((r) => r.test(said));
  const day = /day after|parso|परसों|நாளை மறுநாள்/.test(said)
    ? 2
    : /tomorrow|\bkal\b|कल|நாளை/.test(said)
      ? 1
      : /today|\baaj\b|आज|இன்று/.test(said)
        ? 0
        : weekday >= 0
          ? (weekday - now.getUTCDay() + 7) % 7
          : null;
  if (day !== null) {
    const date = new Date(now.getTime() + day * 86400000)
      .toISOString()
      .slice(0, 10);
    if (!slotsFrom(now).includes(date)) return { intent: "badDay" };
    if (when) return { intent: "slot", body: { date, slot: when } };
  }
  return { intent: other };
}
const NEAR =
  /\blandmark\b|\bnear\b|\bopposite\b|\bbehind\b|\bnext to\b|\bbeside\b|ke paas|ke samne|ke peeche|के पास|के सामने|के पीछे|அருகில்|எதிரில்/i;
// "<lead-in>. line1, line1, near X, [city,] pincode 123456"
// A labelled pincode wins; otherwise there must be exactly one six-digit number.
export function pickPin(text) {
  const labelled = [
    ...text.matchAll(
      /(?:\bpin ?code\b|\bpin\b|पिनकोड|பின்கோடு)\D{0,6}?(\d{6})\b/gi,
    ),
  ].at(-1)?.[1];
  const all = [...new Set(text.match(/\b\d{6}\b/g))];
  return labelled ?? (all.length === 1 ? all[0] : undefined);
}
export function parseAddress(text, city = "") {
  const pincode = pickPin(text);
  const body = text.replace(
    /^.*?(wrong\.\s*it is|galat hai\.|गलत है।|தவறு\.|full address:|missing tha\.|(?:new|correct) address is:?)\s*/i,
    "",
  );
  const parts = body
    .replace(
      /(\bpin ?code\b|\bpin\b|पिनकोड|பின்கோடு)?[\s:-]*\b\d{5,6}\b.*$/i,
      "",
    )
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  // Without commas, split at the landmark word, but only if this is clearly an address.
  if (parts.length === 1 && (pincode || /address/i.test(text))) {
    const m = parts[0].match(
      /^(.+?)\s+(?:near|opposite|behind|next to|beside)\s+(.+)$/i,
    );
    if (m) return { line1: m[1], landmark: m[2], city, pincode };
  }
  const k = parts.findIndex((p) => NEAR.test(p));
  if (k < 1) return null;
  return {
    line1: parts.slice(0, k).join(", "),
    landmark: parts[k].replace(NEAR, "").trim(),
    city: parts[k + 1] ?? city,
    pincode,
  };
}

export async function reply(c, text, tms, store) {
  let p = parse(text);
  const found = parseAddress(text, c.city);
  const pin = found?.pincode ?? (c.partial && pickPin(text));
  if (found && !pin) {
    c.partial = found;
    p = { intent: "needPin" };
  } else if (pin)
    p = { intent: "address", body: { ...(found ?? c.partial), pincode: pin } };
  else if (p.intent === "unknown" && pickPin(text)) p = { intent: "needAddr" };
  const optedOut = isOptedOut(c, store);
  if (p.intent === "unknown" && !optedOut && !c.human)
    p = (await classify(text, slotsFrom(), undefined, c.name)) ?? p;
  if (/[\u0B80-\u0BFF]/.test(text)) c.lang = "ta";
  else if (/[\u0900-\u097F]/.test(text)) c.lang = "hi";
  else if (p.lang) c.lang = p.lang;
  const m = T[c.lang ?? "en"];
  const fill = (str, b) => str.replace("{d}", b?.date).replace("{s}", b?.slot);
  try {
    if (p.intent === "stop") {
      store.db.optOut[c.awb] = true;
      if (c.phoneHash) store.db.optOutPhones[c.phoneHash] = true;
      c.pending = null;
      c.tl ??= [];
      c.tl.push({ at: Date.now(), event: "Customer opted out" });
      await store.save();
      // Local suppression is authoritative even if the carrier API is temporarily unavailable.
      const sent = Promise.resolve(tms.write(c.awb, "opt-out", {})).then(
        async () => {
          c.tl.push({ at: Date.now(), event: "TMS accepted: opt-out" });
          await store.save().catch(() => {});
        },
        async (error) => {
          c.tl ??= [];
          c.tl.push({
            at: Date.now(),
            event: `TMS opt-out failed; desk retry required: ${String(error?.message ?? "unknown error").slice(0, 180)}`,
          });
          await store.save().catch(() => {});
        },
      );
      // Never make the customer wait on a slow TMS.
      let timer;
      await Promise.race([
        sent,
        new Promise((r) => {
          timer = setTimeout(r, 1500);
        }),
      ]);
      clearTimeout(timer);
      return m.stop;
    }
    if (optedOut) return m.stop;
    if (c.human) return null;
    if (p.intent === "badDay") {
      c.pending = null;
      const locale = { hi: "hi-IN", ta: "ta-IN" }[c.lang] ?? "en-IN";
      const days = slotsFrom().map((d) =>
        new Date(d).toLocaleDateString(locale, {
          weekday: "long",
          timeZone: "UTC",
        }),
      );
      return m.badDay.replace("{days}", days.join(", "));
    }
    if (p.intent === "needPin") {
      c.pending = null;
      return m.askPin;
    }
    if (p.intent === "needAddr") {
      c.pending = null;
      return m.askAddr;
    }
    if (p.intent === "abuse") {
      c.pending = null;
      c.human = true;
      return m.bye;
    }
    if (p.intent === "refund") {
      c.pending = null;
      return `${m.noPromise} ${m.ask}`;
    }
    if (p.intent === "address") {
      c.pending = null;
      const area = await tms
        .request("GET", `/v1/pincodes/${pin}`)
        .catch((e) => {
          if (e.status === 404) return { serviceable: false };
          throw e;
        });
      if (area.serviceable === false) return m.badPin;
      c.partial = null;
      c.pending = {
        id: randomUUID(),
        key: randomUUID(),
        action: "address",
        body: p.body,
      };
      const a = p.body;
      return `${[a.line1, a.landmark, a.city, a.pincode].filter(Boolean).join(", ")}\n${m.addr}`;
    }
    if (p.intent === "yes" && c.pending) {
      const change = {
        ...c.pending,
        id: c.pending.id ?? randomUUID(),
        key: c.pending.key ?? randomUUID(),
      };
      // Saved before sending, so it survives a restart. eval/run.js has no action store.
      const claim = await store.actions?.claim({
        id: change.id,
        chatId: c.id,
        kind: change.action,
        body: change.body,
        tmsKey: change.key,
      });
      c.pending = null;
      c.lastActionId = change.id;
      if (claim && !claim.claimed) return null;
      const result = await perform(c, change, tms, store);
      await store.actions?.move(
        c.id,
        change.id,
        ["processing"],
        result.state,
        result.error ? { error: result.error } : null,
      );
      if (result.state === "success") {
        c.outcome = change.action;
        c.resolvedAt = Date.now();
        return confirmation(m, change.action, change.body);
      }
      c.tl ??= [];
      c.tl.push({
        at: Date.now(),
        event:
          result.state === "checking"
            ? `TMS write unconfirmed: ${change.action}`
            : `TMS write failed: ${change.action} (${result.error})`,
      });
      c.human = true;
      return result.state === "checking" ? m.check : m.team;
    }
    c.pending = null; // anything except a plain yes drops the old proposal
    const next = {
      slot: ["reattempt", p.body, fill(m.slot, p.body)],
      refuse: ["rto", { reason: "customer_refused" }, m.rto],
      prepaid: ["payment-mode", { mode: "prepaid" }, m.pre],
    }[p.intent];
    if (next) {
      c.pending = {
        id: randomUUID(),
        key: randomUUID(),
        action: next[0],
        body: next[1],
      };
      return next[2];
    }
    return m.ask;
  } catch (e) {
    c.human = true;
    return e.unknown ? m.check : m.team;
  }
}