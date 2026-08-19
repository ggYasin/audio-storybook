import { requirePlatformAdmin } from "@/lib/admin-auth";
import { tenantDetailDTO, tenantSummaryInclude } from "@/lib/admin-service";
import { tenantActionSchema } from "@/lib/admin-validation";
import { handleError, jsonError, ok } from "@/lib/api";
import { requestMetadata } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/tenancy";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePlatformAdmin();
  if (auth.response) return auth.response;
  try {
    const { id } = await params;
    const { action, reason } = tenantActionSchema.parse(
      await request.json().catch(() => ({})),
    );
    const existing = await prisma.tenant.findUnique({ where: { id } });
    if (!existing) return jsonError("فضای کاری پیدا نشد.", 404);
    const now = new Date();
    const data =
      action === "SUSPEND"
        ? { status: "SUSPENDED" as const, suspendedAt: now, suspendedReason: reason || null }
        : action === "ARCHIVE"
          ? { status: "ARCHIVED" as const, archivedAt: now }
          : action === "RESTORE"
            ? { status: "ACTIVE" as const, archivedAt: null, suspendedAt: null, suspendedReason: null }
            : { status: "ACTIVE" as const, suspendedAt: null, suspendedReason: null };
    const tenant = await prisma.$transaction(async (tx) => {
      const changed = await tx.tenant.update({
        where: { id },
        data,
        include: tenantSummaryInclude,
      });
      if (action === "SUSPEND" || action === "ARCHIVE") {
        await tx.authSession.updateMany({
          where: { activeTenantId: id, revokedAt: null },
          data: { revokedAt: now },
        });
      }
      if (action === "ARCHIVE") {
        await tx.tenantInvitation.updateMany({
          where: { tenantId: id, status: "PENDING" },
          data: { status: "REVOKED", revokedAt: now },
        });
      }
      return changed;
    });
    await writeAudit({
      context: auth.context,
      tenantId: id,
      action: `TENANT.${action}`,
      targetType: "Tenant",
      targetId: id,
      metadata: { reason: reason || null, previousStatus: existing.status },
      ...requestMetadata(request),
    });
    return ok(await tenantDetailDTO(tenant));
  } catch (error) {
    return handleError(error);
  }
}
