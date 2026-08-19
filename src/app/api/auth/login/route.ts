import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import {
  authenticateUser,
  createUserSession,
  normalizeUsername,
  requestMetadata,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth";
import { jsonError, ok, handleError } from "@/lib/api";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/tenancy";
import { loginSchema } from "@/lib/validation";
import { t } from "@/lib/strings";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const attempts = new Map<string, { count: number; first: number }>();

function clientKey(req: NextRequest, username: string): string {
  const fwd = req.headers.get("x-forwarded-for");
  const ip = (fwd ? fwd.split(",")[0].trim() : "") || "local";
  return `${ip}:${normalizeUsername(username)}`;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { username, password } = loginSchema.parse(body);
    const key = clientKey(req, username);
    const now = Date.now();
    const rec = attempts.get(key);
    if (rec && now - rec.first < WINDOW_MS && rec.count >= MAX_ATTEMPTS) {
      return jsonError("تلاش‌های ناموفق زیاد. کمی بعد دوباره تلاش کنید.", 429);
    }

    const identity = await authenticateUser(username, password);
    if (!identity) {
      if (!rec || now - rec.first >= WINDOW_MS) attempts.set(key, { count: 1, first: now });
      else attempts.set(key, { count: rec.count + 1, first: rec.first });
      const meta = requestMetadata(req);
      void writeAudit({
        action: "AUTH.LOGIN_FAILED",
        outcome: "DENIED",
        targetType: "User",
        metadata: { normalizedUsername: normalizeUsername(username) },
        ...meta,
      }).catch(() => undefined);
      return jsonError(t.signInError, 401);
    }

    attempts.delete(key);
    const membership = identity.isSuperAdmin
      ? null
      : await prisma.tenantMembership.findFirst({
          where: {
            userId: identity.id,
            status: "ACTIVE",
            tenant: { status: "ACTIVE" },
          },
          orderBy: [{ role: "asc" }, { createdAt: "asc" }],
        });
    if (!identity.isSuperAdmin && !membership) {
      return jsonError("برای این حساب فضای کاری فعالی وجود ندارد.", 403);
    }

    const meta = requestMetadata(req);
    const session = await createUserSession(identity.id, membership?.tenantId || null, meta);
    const store = await cookies();
    store.set(SESSION_COOKIE, session.token, sessionCookieOptions);
    await writeAudit({
      actorUserId: identity.id,
      tenantId: membership?.tenantId || null,
      action: "AUTH.LOGIN_SUCCEEDED",
      targetType: "AuthSession",
      targetId: session.sessionId,
      ...meta,
    });
    return ok({
      ok: true,
      redirectTo: identity.isSuperAdmin ? "/admin" : "/",
    });
  } catch (error) {
    return handleError(error);
  }
}
