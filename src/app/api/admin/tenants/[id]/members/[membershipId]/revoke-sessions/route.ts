import { requireTenantAdministrator } from "@/lib/admin-auth";
import { handleError, jsonError, ok } from "@/lib/api";
import { requestMetadata } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/tenancy";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; membershipId: string }> },
) {
  const { id: tenantId, membershipId } = await params;
  const auth = await requireTenantAdministrator(tenantId);
  if (auth.response) return auth.response;
  try {
    const membership = await prisma.tenantMembership.findFirst({
      where: { id: membershipId, tenantId },
    });
    if (!membership) return jsonError("عضو پیدا نشد.", 404);
    const result = await prisma.authSession.updateMany({
      where: { userId: membership.userId, activeTenantId: tenantId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await writeAudit({
      context: auth.context,
      tenantId,
      action: "MEMBERSHIP.TENANT_SESSIONS_REVOKED",
      targetType: "TenantMembership",
      targetId: membershipId,
      metadata: { count: result.count },
      ...requestMetadata(request),
    });
    return ok({ revoked: result.count, scope: "TENANT" });
  } catch (error) {
    return handleError(error);
  }
}
