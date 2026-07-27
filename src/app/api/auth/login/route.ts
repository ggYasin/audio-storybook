import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { createSessionToken, verifyCredentialsAsync, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { jsonError, ok, handleError } from "@/lib/api";
import { loginSchema } from "@/lib/validation";
import { t } from "@/lib/strings";

// Simple in-memory throttle: single-node self-hosted app, so a Map is enough to blunt online
// password guessing against the one owner account.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const attempts = new Map<string, { count: number; first: number }>();

function clientKey(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd ? fwd.split(",")[0].trim() : "") || "local";
}

export async function POST(req: NextRequest) {
  try {
    const key = clientKey(req);
    const now = Date.now();
    const rec = attempts.get(key);
    if (rec && now - rec.first < WINDOW_MS && rec.count >= MAX_ATTEMPTS) {
      return jsonError("تلاش‌های ناموفق زیاد. کمی بعد دوباره تلاش کنید.", 429);
    }

    const body = await req.json().catch(() => ({}));
    const { username, password } = loginSchema.parse(body);

    if (!(await verifyCredentialsAsync(username, password))) {
      // Record the failed attempt (reset the window if it has elapsed).
      if (!rec || now - rec.first >= WINDOW_MS) attempts.set(key, { count: 1, first: now });
      else attempts.set(key, { count: rec.count + 1, first: rec.first });
      return jsonError(t.signInError, 401);
    }

    // Successful login clears the throttle for this client.
    attempts.delete(key);

    const token = await createSessionToken(username);
    const store = await cookies();
    store.set(SESSION_COOKIE, token, sessionCookieOptions);
    return ok({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
