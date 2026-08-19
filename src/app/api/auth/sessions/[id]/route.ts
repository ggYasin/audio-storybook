import { cookies } from "next/headers";
import {
  getSessionContext,
  verifyPasswordHash,
  SESSION_COOKIE,
} from "@/lib/auth";
import { handleError, jsonError, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/tenancy";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const context = await getSessionContext();
    if (!context) return jsonError("برای دسترسی باید وارد شوید.", 401);
    if (context.actorUserId) return jsonError("این عملیات در حالت ورود موقت مجاز نیست.", 403);
    const { id } = await params;
    const session = await prisma.authSession.findFirst({
      where: { id, userId: context.userId, revokedAt: null },
    });
    if (!session) return jsonError("نشست پیدا نشد.", 404);
    if (id === context.sessionId) {
      const body = await request.json().catch(() => ({}));
      const user = await prisma.user.findUniqueOrThrow({ where: { id: context.userId } });
      if (
        body?.confirmCurrent !== true ||
        typeof body?.currentPassword !== "string" ||
        !verifyPasswordHash(body.currentPassword, user.passwordHash)
      ) {
        return jsonError("برای خروج این دستگاه، رمز عبور فعلی را تأیید کنید.", 422);
      }
    }
    await prisma.authSession.update({ where: { id }, data: { revokedAt: new Date() } });
    await writeAudit({
      context,
      action: "AUTH.SESSION_REVOKED",
      targetType: "AuthSession",
      targetId: id,
      metadata: { current: id === context.sessionId },
    });
    if (id === context.sessionId) {
      const store = await cookies();
      store.delete(SESSION_COOKIE);
    }
    return ok({ ok: true, signedOut: id === context.sessionId });
  } catch (error) {
    return handleError(error);
  }
}
