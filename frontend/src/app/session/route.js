const backend = (process.env.BACKEND_URL || 'http://localhost:4000').replace(/\/$/, '');
const cookie = (value, age) => `gotchu_admin=${encodeURIComponent(value)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${process.env.VERCEL ? '; Secure' : ''}`;
const reply = (ok, status, set) => Response.json({ ok }, { status, headers: set ? { 'Set-Cookie': set } : {} });

export async function POST(req) {
  const { token } = await req.json().catch(() => ({}));
  if (!token) return reply(false, 400);
  const res = await fetch(`${backend}/api/admin/chats`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }).catch(() => null);
  if (!res?.ok) return reply(false, res?.status === 401 ? 401 : 502);
  return reply(true, 200, cookie(token, 28800));
}
export async function GET(req) { return reply(/(^|; )gotchu_admin=/.test(req.headers.get('cookie') ?? ''), 200); }
export async function DELETE() { return reply(true, 200, cookie('', 0)); }
