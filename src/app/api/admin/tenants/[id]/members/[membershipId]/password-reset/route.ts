import { requirePlatformAdmin } from "@/lib/admin-auth";
import { handleError, jsonError, ok } from "@/lib/api";
import { requestMetadata } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { createOpaqueToken, writeAudit } from "@/lib/tenancy";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; membershipId: string }> },
) {
  const auth = await requirePlatformAdmin();
  if (auth.response) return auth.response;
  try {
    const { id: tenantId, membershipId } = await params;
    const membership = await prisma.tenantMembership.findFirst({
      where: { id: membershipId, tenantId },
      include: { user: true },
    });
    if (!membership) return jsonError("عضو پیدا نشد.", 404);
    const { token, tokenHash } = createOpaqueToken();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: { userId: membership.userId, usedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.passwordResetToken.create({
        data: {
          tenantId,
          userId: membership.userId,
          tokenHash,
          expiresAt,
          createdByUserId: auth.context.userId,
        },
      });
    });
    await writeAudit({
      context: auth.context,
      tenantId,
      action: "USER.PASSWORD_RESET_ISSUED",
      targetType: "User",
      targetId: membership.userId,
      ...requestMetadata(request),
    });
    return ok({
      resetUrl: `${new URL(request.url).origin}/password-reset/${token}`,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (error) {
    return handleError(error);
  }
}
