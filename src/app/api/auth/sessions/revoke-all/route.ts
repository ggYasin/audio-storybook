import { getSessionContext } from "@/lib/auth";
import { handleError, jsonError, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/tenancy";

export async function POST() {
  try {
    const context = await getSessionContext();
    if (!context) return jsonError("برای دسترسی باید وارد شوید.", 401);
    if (context.actorUserId) return jsonError("این عملیات در حالت ورود موقت مجاز نیست.", 403);
    const result = await prisma.authSession.updateMany({
      where: { userId: context.userId, id: { not: context.sessionId }, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await writeAudit({
      context,
      action: "AUTH.OTHER_SESSIONS_REVOKED",
      targetType: "User",
      targetId: context.userId,
      metadata: { count: result.count },
    });
    return ok({ ok: true, revokedCount: result.count, currentPreserved: true });
  } catch (error) {
    return handleError(error);
  }
}
