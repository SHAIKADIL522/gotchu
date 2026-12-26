// Sends one confirmed change and reports what is actually known about it.
export const optedOut = (c, store) =>
  Boolean(
    store.db.optOut[c.awb] ||
    (c.phoneHash && store.db.optOutPhones[c.phoneHash]),
  );

export async function perform(c, { action, body, key }, tms, store) {
  try {
    await tms.write(c.awb, action, body, {
      key,
      stop: () => optedOut(c, store),
    });
    return { state: "success" };
  } catch (e) {
    if (e.stopped)
      return { state: e.sent ? "checking" : "failed", error: "opted out" };
    // A clear rejection is failed. 408/409 and lost responses may still have been applied.
    if (e.status && ![408, 409].includes(e.status))
      return { state: "failed", error: `TMS ${e.status}` };
    if (e.unknown || e.status)
      return { state: "checking", error: "outcome unknown" };
    return { state: "failed", error: "not sent" };
  }
}

export function confirmation(m, action, body) {
  return action === "address"
    ? m.okAddr
    : action === "rto"
      ? m.okRto
      : action === "payment-mode"
        ? m.okPre
        : m.okSlot.replace("{d}", body?.date).replace("{s}", body?.slot);
}
