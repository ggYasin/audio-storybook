import { cookies } from "next/headers";
import { getSessionContext, SESSION_COOKIE } from "@/lib/auth";
import { ok } from "@/lib/api";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/tenancy";

export async function POST() {
  const context = await getSessionContext();
  if (context) {
    await prisma.authSession.updateMany({
      where: { id: context.sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await writeAudit({
      context,
      action: "AUTH.LOGOUT",
      targetType: "AuthSession",
      targetId: context.sessionId,
    });
  }
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  return ok({ ok: true });
}
