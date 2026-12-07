import { NextRequest, NextResponse } from "next/server";

const PUBLIC_ROUTES = new Set([
  "/login",
  "/register",
  "/verify-email",
  "/terms",
  "/privacy",
  "/forgot-password",
  "/reset-password",
  "/access-denied",
  "/access-pending",
  "/session-expired",
]);

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (
    PUBLIC_ROUTES.has(pathname) ||
    pathname.startsWith("/_next/") ||
    pathname.startsWith("/branding-assets/") ||
    pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }
  // A host-only refresh cookie issued by a separate API hostname is not
  // available to Next.js middleware. Let AuthProvider restore the session
  // against that API; protected API endpoints enforce JWT, session and RBAC.
  if (refreshCookieLivesOnApiHost(request)) {
    return NextResponse.next();
  }
  if (!request.cookies.get("jms_refresh")?.value) {
    const login = new URL("/login", request.url);
    login.searchParams.set("redirect", `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

function refreshCookieLivesOnApiHost(request: NextRequest) {
  try {
    const api = new URL(
      process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001",
      request.nextUrl.origin,
    );
    return api.hostname !== request.nextUrl.hostname;
  } catch {
    return false;
  }
}

export const config = {
  matcher: ["/((?!api).*)"],
};
