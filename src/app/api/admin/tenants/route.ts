import { randomBytes } from "node:crypto";
import type { Prisma, TenantPlan, TenantStatus } from "@prisma/client";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import {
  PLAN_DEFAULTS,
  tenantDetailDTO,
  tenantSummaryDTO,
  tenantSummaryInclude,
} from "@/lib/admin-service";
import { tenantCreateSchema } from "@/lib/admin-validation";
import { ApiError, handleError, ok } from "@/lib/api";
import { normalizeUsername, requestMetadata } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  createOpaqueToken,
  normalizeEmail,
  normalizeTenantSlug,
  writeAudit,
} from "@/lib/tenancy";

function integerParam(value: string | null, fallback: number, maximum: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, maximum) : fallback;
}

export async function GET(request: Request) {
  const auth = await requirePlatformAdmin();
  if (auth.response) return auth.response;
  try {
    const url = new URL(request.url);
    const page = integerParam(url.searchParams.get("page"), 1, 1_000_000);
    const pageSize = integerParam(url.searchParams.get("pageSize"), 20, 100);
    const q = url.searchParams.get("q")?.trim();
    const status = url.searchParams.get("status") as TenantStatus | null;
    const plan = url.searchParams.get("plan") as TenantPlan | null;
    const sort = url.searchParams.get("sort") || "updatedAt";
    const order = url.searchParams.get("order") === "asc" ? "asc" : "desc";
    const where: Prisma.TenantWhereInput = {
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { slug: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
      ...(status && ["ACTIVE", "SUSPENDED", "ARCHIVED"].includes(status) ? { status } : {}),
      ...(plan && ["FREE", "STANDARD", "PREMIUM", "ENTERPRISE"].includes(plan)
        ? { plan }
        : {}),
    };
    const orderBy: Prisma.TenantOrderByWithRelationInput =
      sort === "name"
        ? { name: order }
        : sort === "createdAt"
          ? { createdAt: order }
          : sort === "storage"
            ? { storageUsedBytes: order }
            : sort === "members"
              ? { memberships: { _count: order } }
              : { updatedAt: order };
    const [items, total] = await Promise.all([
      prisma.tenant.findMany({
        where,
        include: tenantSummaryInclude,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.tenant.count({ where }),
    ]);
    return ok({
      items: items.map(tenantSummaryDTO),
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  const auth = await requirePlatformAdmin();
  if (auth.response) return auth.response;
  try {
    const body = tenantCreateSchema.parse(await request.json().catch(() => ({})));
    const baseSlug = normalizeTenantSlug(body.slug || body.name);
    if (!baseSlug) throw new ApiError("شناسهٔ کوتاه فضای کاری نامعتبر است.", 422);
    const slug = body.slug ? baseSlug : `${baseSlug}-${randomBytes(3).toString("hex")}`;
    const defaults = PLAN_DEFAULTS[body.plan];
    const { token, tokenHash } = createOpaqueToken();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const tenant = await prisma.$transaction(async (tx) => {
      const created = await tx.tenant.create({
        data: {
          name: body.name,
          slug,
          plan: body.plan,
          internalNotes: body.internalNotes || null,
          maxMembers: body.quotas?.maxMembers ?? defaults.maxMembers,
          maxBooks: body.quotas?.maxBooks ?? defaults.maxBooks,
          maxStorageBytes: BigInt(
            body.quotas?.maxStorageBytes ?? Number(defaults.maxStorageBytes),
          ),
        },
      });
      await tx.tenantInvitation.create({
        data: {
          tenantId: created.id,
          invitedUsername: normalizeUsername(body.ownerUsername),
          invitedDisplayName: body.ownerDisplayName || null,
          email: body.ownerEmail || null,
          normalizedEmail: normalizeEmail(body.ownerEmail),
          role: "OWNER",
          tokenHash,
          expiresAt,
          invitedByUserId: auth.context.userId,
        },
      });
      return tx.tenant.findUniqueOrThrow({
        where: { id: created.id },
        include: tenantSummaryInclude,
      });
    });
    const meta = requestMetadata(request);
    await writeAudit({
      context: auth.context,
      tenantId: tenant.id,
      action: "TENANT.CREATED",
      targetType: "Tenant",
      targetId: tenant.id,
      metadata: { plan: tenant.plan, ownerUsername: normalizeUsername(body.ownerUsername) },
      ...meta,
    });
    const origin = new URL(request.url).origin;
    return ok(
      {
        tenant: await tenantDetailDTO(tenant),
        inviteUrl: `${origin}/invite/${token}`,
        invitationExpiresAt: expiresAt.toISOString(),
      },
      { status: 201 },
    );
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
