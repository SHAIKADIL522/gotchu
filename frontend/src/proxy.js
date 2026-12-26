import { NextResponse } from "next/server";
export function proxy(req) {
  const token = req.cookies.get("gotchu_admin")?.value;
  if (!token) return NextResponse.next();
  const headers = new Headers(req.headers);
  headers.set("authorization", `Bearer ${token}`);
  return NextResponse.next({ request: { headers } });
}
export const config = { matcher: "/api/admin/:path*" };
