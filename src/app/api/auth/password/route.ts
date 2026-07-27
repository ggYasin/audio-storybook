import { cookies } from "next/headers";
import { changePassword, createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth";
import { jsonError, ok, requireAuth, handleError } from "@/lib/api";
import { passwordChangeSchema } from "@/lib/validation";

/** Change the single owner password and refresh this browser's long-lived session. */
export async function PATCH(req: Request) {
  const denied = await requireAuth();
  if (denied) return denied;

  try {
    const body = await req.json().catch(() => ({}));
    const { currentPassword, newPassword } = passwordChangeSchema.parse(body);
    const changed = await changePassword(currentPassword, newPassword);
    if (!changed) return jsonError("رمز عبور فعلی نادرست است.", 401);

    const username = process.env.APP_USERNAME || "parent";
    const store = await cookies();
    store.set(SESSION_COOKIE, await createSessionToken(username), sessionCookieOptions);
    return ok({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
