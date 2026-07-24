import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

/**
 * Edge middleware: everything except the login page, the login API, and static assets requires
 * a valid session cookie. Unauthenticated page requests redirect to /login; API requests get 401.
 * (Uses jose directly because Node crypto isn't available in the edge runtime.)
 */

const SESSION_COOKIE = "sb_session";

const PUBLIC_PATHS = ["/login"];
const PUBLIC_API = ["/api/auth/login", "/api/health"];
// Browser-requested metadata assets that must load before sign-in.
const PUBLIC_ASSETS = ["/manifest.webmanifest", "/icon.svg"];

async function hasValidSession(req: NextRequest): Promise<boolean> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return false;
  const secret = process.env.SESSION_SECRET;
  if (!secret) return false;
  try {
    await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ["HS256"] });
    return true;
  } catch {
    return false;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  const isPublicPage = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const isPublicApi = PUBLIC_API.some((p) => pathname === p);
  const isPublicAsset = PUBLIC_ASSETS.includes(pathname);
  if (isPublicPage || isPublicApi || isPublicAsset) return NextResponse.next();

  if (await hasValidSession(req)) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "برای دسترسی باید وارد شوید." }, { status: 401 });
  }

  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";
  return NextResponse.redirect(loginUrl);
}

export const config = {
  // Run on everything except Next internals and static files.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp|gif|ico)$).*)"],
};
