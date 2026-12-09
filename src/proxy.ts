import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Optimistic check only: bounce signed-out visitors away from staff areas.
 * Role authorization is enforced server-side in each area's layout (requireRole)
 * and again inside every server action.
 */
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard", "/desk/:path*", "/tech/:path*", "/admin/:path*", "/manage/:path*", "/notifications", "/print/:path*"],
};
