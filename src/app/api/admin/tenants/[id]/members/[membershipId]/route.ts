import { requireTenantAdministrator } from "@/lib/admin-auth";
import { memberUpdateSchema } from "@/lib/admin-validation";
import { handleError, jsonError, ok } from "@/lib/api";
import { requestMetadata } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  assertMembershipChangeKeepsOwner,
  TenantOperationError,
  writeAudit,
} from "@/lib/tenancy";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; membershipId: string }> },
) {
  const { id: tenantId, membershipId } = await params;
  const auth = await requireTenantAdministrator(tenantId);
  if (auth.response) return auth.response;
  try {
    const body = memberUpdateSchema.parse(await request.json().catch(() => ({})));
    const updated = await prisma.$transaction(async (tx) => {
      const membership = await tx.tenantMembership.findFirst({
        where: { id: membershipId, tenantId },
        include: { user: true },
      });
      if (!membership) throw new TenantOperationError("عضو پیدا نشد.", 404, "MEMBER_NOT_FOUND");
      if (!auth.platformAdmin) {
        const actorRole = auth.context.role;
        if (
          actorRole === "ADMIN" &&
          (membership.role === "OWNER" ||
            membership.role === "ADMIN" ||
            body.role === "OWNER" ||
            body.role === "ADMIN")
        ) {
          throw new TenantOperationError("مدیر نمی‌تواند نقش هم‌سطح یا مالک را تغییر دهد.", 403);
        }
        if (actorRole !== "OWNER" && body.role === "OWNER") {
          throw new TenantOperationError("فقط مالک می‌تواند مالک دیگری تعیین کند.", 403);
        }
      }
      await assertMembershipChangeKeepsOwner(tx, membership, body);
      return tx.tenantMembership.update({
        where: { id: membership.id },
        data: { role: body.role, status: body.status },
        include: {
          user: {
            include: {
              sessions: {
                where: { activeTenantId: tenantId, revokedAt: null, expiresAt: { gt: new Date() } },
                orderBy: { lastSeenAt: "desc" },
              },
            },
          },
        },
      });
    });
    if (body.status === "SUSPENDED") {
      await prisma.authSession.updateMany({
        where: { userId: updated.userId, activeTenantId: tenantId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await writeAudit({
      context: auth.context,
      tenantId,
      action: "MEMBERSHIP.UPDATED",
      targetType: "TenantMembership",
      targetId: membershipId,
      metadata: { role: body.role, status: body.status },
      ...requestMetadata(request),
    });
    return ok({
      id: updated.id,
      userId: updated.userId,
      tenantId,
      displayName: updated.user.displayName,
      username: updated.user.username,
      role: updated.role,
      status: updated.status,
      lastActiveAt: updated.user.sessions[0]?.lastSeenAt.toISOString() || null,
      createdAt: updated.createdAt.toISOString(),
      sessionCount: updated.user.sessions.length,
      capabilities: [
        "EDIT_ROLE",
        "EDIT_STATUS",
        "REVOKE_SESSIONS",
        ...(auth.platformAdmin
          ? ["RESET_PASSWORD", "REVOKE_ALL_SESSIONS", "IMPERSONATE"]
          : []),
      ],
    });
  } catch (error) {
    return handleError(error);
  }
}
