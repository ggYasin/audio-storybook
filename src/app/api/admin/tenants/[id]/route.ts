import { requirePlatformAdmin } from "@/lib/admin-auth";
import {
  findTenantSummaryOrNull,
  tenantDetailDTO,
  tenantSummaryInclude,
} from "@/lib/admin-service";
import { tenantUpdateSchema } from "@/lib/admin-validation";
import { ApiError, handleError, jsonError, ok } from "@/lib/api";
import { requestMetadata } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { normalizeTenantSlug, writeAudit } from "@/lib/tenancy";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePlatformAdmin();
  if (auth.response) return auth.response;
  try {
    const { id } = await params;
    const tenant = await findTenantSummaryOrNull(id);
    if (!tenant) return jsonError("فضای کاری پیدا نشد.", 404);
    return ok(await tenantDetailDTO(tenant));
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requirePlatformAdmin();
  if (auth.response) return auth.response;
  try {
    const { id } = await params;
    const body = tenantUpdateSchema.parse(await request.json().catch(() => ({})));
    const current = await prisma.tenant.findUnique({ where: { id } });
    if (!current) return jsonError("فضای کاری پیدا نشد.", 404);
    const slug = body.slug === undefined ? undefined : normalizeTenantSlug(body.slug);
    if (body.slug !== undefined && !slug) throw new ApiError("شناسهٔ کوتاه نامعتبر است.", 422);
    const updated = await prisma.tenant.update({
      where: { id },
      data: {
        name: body.name,
        slug,
        plan: body.plan,
        internalNotes: body.internalNotes,
        maxMembers: body.quotas?.maxMembers,
        maxBooks: body.quotas?.maxBooks,
        maxStorageBytes:
          body.quotas?.maxStorageBytes === undefined
            ? undefined
            : BigInt(body.quotas.maxStorageBytes),
      },
      include: tenantSummaryInclude,
    });
    await writeAudit({
      context: auth.context,
      tenantId: id,
      action: "TENANT.UPDATED",
      targetType: "Tenant",
      targetId: id,
      metadata: {
        changedFields: Object.keys(body),
        previousPlan: current.plan,
        nextPlan: updated.plan,
      },
      ...requestMetadata(request),
    });
    return ok(await tenantDetailDTO(updated));
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return handleError(new ApiError("این شناسهٔ کوتاه قبلاً استفاده شده است.", 409));
    }
    return handleError(error);
  }
}
