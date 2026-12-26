import { createHash, timingSafeEqual } from "node:crypto";
const digest = (v) => createHash("sha256").update(String(v)).digest();
export const secretOk = (given, secret) =>
  Boolean(
    secret &&
    secret.length >= 16 &&
    given &&
    timingSafeEqual(digest(given), digest(secret)),
  );
// At most one run per gap; calls in between collapse into one trailing run.
export function throttle(run, gapMs) {
  let last = -Infinity,
    timer = null;
  const fire = () => {
    timer = null;
    last = Date.now();
    Promise.resolve()
      .then(run)
      .catch(() => {});
  };
  return () => {
    if (!timer)
      timer = setTimeout(fire, Math.max(0, last + gapMs - Date.now()));
  };
}
