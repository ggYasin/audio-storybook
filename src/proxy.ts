import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

/**
 * Proxy / auth guard (Next.js 16): everything except the login page, the login API, and static assets
 * requires a valid session cookie. Unauthenticated page requests redirect to /login; API requests get 401.
 */

const SESSION_COOKIE = "sb_session";

const PUBLIC_PATHS = ["/login", "/invite", "/password-reset"];
const PUBLIC_API = ["/api/auth/login", "/api/health"];
const PUBLIC_API_PREFIXES = ["/api/invitations/", "/api/password-reset/"];
// Browser-requested metadata assets that must load before sign-in.
const PUBLIC_ASSETS = ["/manifest.webmanifest", "/icon.svg", "/sw.js"];

async function hasValidSession(req: NextRequest): Promise<boolean> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return false;
  const secret = process.env.SESSION_SECRET;
  if (!secret) return false;
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      algorithms: ["HS256"],
    });
    return (
      typeof payload.sub === "string" &&
      typeof payload.sid === "string" &&
      typeof payload.sv === "number"
    );
  } catch {
    return false;
  }
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const isPublicPage = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const isPublicApi = PUBLIC_API.some((p) => pathname === p);
  const isPublicApiPrefix = PUBLIC_API_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  const isPublicAsset =
    PUBLIC_ASSETS.includes(pathname) ||
    pathname.startsWith("/icons/") ||
    pathname.startsWith("/screenshots/") ||
    pathname.startsWith("/swe-worker") ||
    pathname.startsWith("/workers/") ||
    pathname.startsWith("/vendor/");

  if (isPublicPage || isPublicApi || isPublicApiPrefix || isPublicAsset) return NextResponse.next();

  if (await hasValidSession(req)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "برای دسترسی باید وارد شوید." }, { status: 401 });
  }

  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";
  return NextResponse.redirect(loginUrl);
}

// Backward compatibility alias for Next.js middleware runner
export const middleware = proxy;

export const config = {
  // Run on everything except Next internals and static files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw\\.js|swe-worker|icons/|screenshots/|.*\\.(?:svg|png|jpg|jpeg|webp|gif|ico)$).*)"],
};
