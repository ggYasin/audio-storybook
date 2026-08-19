import { cookies } from "next/headers";
import {
  changePasswordForUser,
  createUserSession,
  getSessionContext,
  requestMetadata,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth";
import { jsonError, ok, handleError } from "@/lib/api";
import { passwordChangeSchema } from "@/lib/validation";
import { writeAudit } from "@/lib/tenancy";

export async function PATCH(req: Request) {
  try {
    const context = await getSessionContext();
    if (!context) return jsonError("برای دسترسی باید وارد شوید.", 401);
    if (context.actorUserId) return jsonError("در حالت ورود موقت تغییر رمز مجاز نیست.", 403);
    const body = await req.json().catch(() => ({}));
    const { currentPassword, newPassword } = passwordChangeSchema.parse(body);
    const changed = await changePasswordForUser(context, currentPassword, newPassword);
    const meta = requestMetadata(req);
    if (!changed) {
      await writeAudit({
        context,
        action: "AUTH.PASSWORD_CHANGE",
        outcome: "DENIED",
        targetType: "User",
        targetId: context.userId,
        ...meta,
      });
      return jsonError("رمز عبور فعلی نادرست است.", 401);
    }
    const fresh = await createUserSession(context.userId, context.activeTenantId, meta);
    const store = await cookies();
    store.set(SESSION_COOKIE, fresh.token, sessionCookieOptions);
    await writeAudit({
      context,
      action: "AUTH.PASSWORD_CHANGED",
      targetType: "User",
      targetId: context.userId,
      ...meta,
    });
    return ok({ ok: true });
  } catch (error) {
    return handleError(error);
  }
}
