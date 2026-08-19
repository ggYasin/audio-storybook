import { cookies } from "next/headers";
import { z } from "zod";
import {
  createUserSession,
  getSessionContext,
  requestMetadata,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth";
import { handleError, jsonError, ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/tenancy";

const schema = z.object({ tenantId: z.string().min(1).max(200) });

export async function POST(request: Request) {
  try {
    const context = await getSessionContext();
    if (!context) return jsonError("برای دسترسی باید وارد شوید.", 401);
    if (context.actorUserId) return jsonError("در حالت ورود موقت تعویض فضا مجاز نیست.", 403);
    const { tenantId } = schema.parse(await request.json().catch(() => ({})));
    const membership = await prisma.tenantMembership.findUnique({
      where: { tenantId_userId: { tenantId, userId: context.userId } },
      include: { tenant: true },
    });
    if (!membership || membership.status !== "ACTIVE" || membership.tenant.status !== "ACTIVE") {
      return jsonError("فضای کاری در دسترس نیست.", 404);
    }
    const meta = requestMetadata(request);
    const nextSession = await createUserSession(context.userId, tenantId, meta);
    await prisma.authSession.updateMany({
      where: { id: context.sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const store = await cookies();
    store.set(SESSION_COOKIE, nextSession.token, sessionCookieOptions);
    await writeAudit({
      context,
      tenantId,
      action: "AUTH.TENANT_SWITCHED",
      targetType: "Tenant",
      targetId: tenantId,
      ...meta,
    });
    return ok({ ok: true, activeTenantId: tenantId, redirectTo: "/" });
  } catch (error) {
    return handleError(error);
  }
}
