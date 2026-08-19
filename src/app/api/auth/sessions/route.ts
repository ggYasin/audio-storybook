import { getSessionContext } from "@/lib/auth";
import { handleError, jsonError, ok } from "@/lib/api";
import { prisma } from "@/lib/db";

export async function GET() {
  try {
    const context = await getSessionContext();
    if (!context) return jsonError("برای دسترسی باید وارد شوید.", 401);
    if (context.actorUserId) return jsonError("این عملیات در حالت ورود موقت مجاز نیست.", 403);
    const sessions = await prisma.authSession.findMany({
      where: { userId: context.userId, revokedAt: null, expiresAt: { gt: new Date() } },
      include: { activeTenant: { select: { id: true, name: true } } },
      orderBy: { lastSeenAt: "desc" },
    });
    return ok({
      items: sessions.map((session) => ({
        id: session.id,
        activeTenant: session.activeTenant,
        userAgent: session.userAgent,
        ipAddress: session.ipAddress,
        createdAt: session.createdAt.toISOString(),
        lastSeenAt: session.lastSeenAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
        current: session.id === context.sessionId,
      })),
    });
  } catch (error) {
    return handleError(error);
  }
}
