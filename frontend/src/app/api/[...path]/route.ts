/**
 * Backend-for-frontend proxy. The browser only ever talks to this same-origin route:
 *  - the JWT lives in an httpOnly, SameSite=Lax cookie, so page JavaScript (and any XSS) can't read it;
 *  - this handler copies it into an Authorization header for the FastAPI backend;
 *  - BACKEND_URL stays server-side, and no secret is ever exposed to the browser.
 */
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
const BACKEND = process.env.BACKEND_URL ?? "http://localhost:8000";
const COOKIE = "dm_token";
const FORWARD_HEADERS = ["content-type", "content-length", "x-request-id", "accept"];

async function proxy(req: NextRequest, { params }: { params: { path: string[] } }) {
  const path = params.path.join("/");
  const headers = new Headers();
  for (const h of FORWARD_HEADERS) { const v = req.headers.get(h); if (v) headers.set(h, v); }
  const token = req.cookies.get(COOKIE)?.value;
  if (token) headers.set("authorization", `Bearer ${token}`);
  const ip = req.headers.get("x-forwarded-for");
  if (ip) headers.set("x-forwarded-for", ip);

  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  let upstream: Response;
  try {
    upstream = await fetch(`${BACKEND}/api/${path}${req.nextUrl.search}`, {
      method: req.method, headers, body: hasBody ? req.body : undefined, redirect: "manual", cache: "no-store",
      // @ts-expect-error Node's fetch needs `duplex` to stream a request body
      duplex: "half",
    });
  } catch {
    return NextResponse.json({ error: { code: "backend_unreachable", message: "The service is temporarily unavailable. Try again in a moment.", details: null }, request_id: null }, { status: 502 });
  }

  const text = await upstream.text();
  const out = new NextResponse(text, { status: upstream.status });
  for (const h of ["content-type", "retry-after", "x-request-id"]) { const v = upstream.headers.get(h); if (v) out.headers.set(h, v); }

  const secure = process.env.COOKIE_SECURE === "true";
  if (upstream.ok && (path === "auth/login" || path === "auth/signup")) {
    const body = JSON.parse(text);
    const { access_token, expires_in, ...rest } = body.data;
    out.cookies.set(COOKIE, access_token, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: expires_in });
    // the token is removed from the body: the browser never sees it
    return NextResponse.json({ ...body, data: rest }, { status: upstream.status, headers: out.headers });
  }
  if (path === "auth/logout" || upstream.status === 401) out.cookies.set(COOKIE, "", { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 0 });
  return out;
}

export { proxy as GET, proxy as POST, proxy as DELETE };
