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
  if (!request.cookies.get("jms_refresh")?.value) {
    const login = new URL("/login", request.url);
    login.searchParams.set("redirect", `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api).*)"],
};
