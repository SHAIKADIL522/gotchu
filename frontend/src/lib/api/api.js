export async function api(path, { body, token, timeout = 20000 } = {}) {
  const res = await fetch(`/api${path}`, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(timeout),
    headers: {
      ...(body && { "Content-Type": "application/json" }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  if (!res.ok)
    throw Object.assign(new Error(`Request failed (${res.status})`), {
      status: res.status,
    });
  return res.json();
}
export const newId = () => crypto.randomUUID();
