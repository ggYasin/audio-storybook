import { requirePlatformAdmin } from "@/lib/admin-auth";
import { platformUserUpdateSchema } from "@/lib/admin-validation";
import { handleError, jsonError, ok } from "@/lib/api";
import { requestMetadata } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { assertPlatformUserChangeKeepsSuperAdmin, writeAudit } from "@/lib/tenancy";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePlatformAdmin(); if (auth.response) return auth.response;
  try { const { id } = await params; const body = platformUserUpdateSchema.parse(await request.json().catch(() => ({})));
    const user = await prisma.$transaction(async (tx) => {
      const current = await tx.user.findUnique({ where: { id } });
      if (!current || current.deletedAt) return null;
      await assertPlatformUserChangeKeepsSuperAdmin(tx, current, body);
      const updated = await tx.user.update({
        where: { id },
        data: {
          displayName: body.displayName,
          status: body.status,
          isSuperAdmin: body.isSuperAdmin,
          ...(body.status === "SUSPENDED" ? { sessionVersion: { increment: 1 } } : {}),
        },
        include: {
          _count: {
            select: {
              memberships: true,
              sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } } },
            },
          },
        },
      });
      if (body.status === "SUSPENDED") {
        await tx.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      }
      return updated;
    });
    if (!user) return jsonError("کاربر پیدا نشد.", 404); await writeAudit({ context: auth.context, action: "USER.UPDATED", targetType: "User", targetId: id, metadata: { changedFields: Object.keys(body) }, ...requestMetadata(request) });
    return ok({ id: user.id, username: user.username, displayName: user.displayName, status: user.status, isSuperAdmin: user.isSuperAdmin, membershipCount: user._count.memberships, activeSessionCount: user._count.sessions, lastLoginAt: user.lastLoginAt?.toISOString() ?? null, createdAt: user.createdAt.toISOString(), capabilities: user.id === auth.context.userId ? ["REVOKE_SESSIONS"] : ["UPDATE_USER", "REVOKE_SESSIONS"] });
  } catch (error) { return handleError(error); }
}
