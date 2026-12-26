import { createHmac } from "node:crypto";

// Pilot customers are in India. Ten-digit local numbers are normalized to +91;
// already country-coded numbers are retained. Store only the HMAC, never the phone.
export function normalizePhone(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  let digits = String(value).replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  if (digits.length < 11 || digits.length > 15 || digits.startsWith("0"))
    return null;
  return `+${digits}`;
}

export function hashPhone(value, secret) {
  const normalized = normalizePhone(value);
  if (!normalized || typeof secret !== "string" || secret.length < 32)
    return null;
  return createHmac("sha256", secret).update(normalized, "utf8").digest("hex");
}
