import { NextResponse, type NextRequest } from "next/server";

/** Cheap first line of defence: no session cookie => no dashboard. The API still enforces auth on every call. */
export function middleware(req: NextRequest) {
  const hasSession = Boolean(req.cookies.get("dm_token")?.value);
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/dashboard") && !hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if ((pathname === "/login" || pathname === "/signup") && hasSession) {
    const url = req.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/dashboard/:path*", "/login", "/signup"] };
