import type { Prisma, Tenant } from "@prisma/client";
import { prisma } from "./db";
import { getTenantUsage, tenantQuotaDTO } from "./tenancy";

const tenantSummaryInclude = {
  memberships: {
    where: { role: "OWNER", status: "ACTIVE" },
    include: { user: { select: { username: true, displayName: true } } },
    orderBy: { createdAt: "asc" },
    take: 1,
  },
  _count: {
    select: {
      memberships: { where: { status: "ACTIVE" } },
      books: { where: { deletedAt: null } },
    },
  },
} satisfies Prisma.TenantInclude;

export type TenantWithSummary = Prisma.TenantGetPayload<{
  include: typeof tenantSummaryInclude;
}>;

export { tenantSummaryInclude };

export function tenantSummaryDTO(tenant: TenantWithSummary) {
  const owner = tenant.memberships[0]?.user;
  return {
    id: tenant.id,
    name: tenant.name,
    slug: tenant.slug,
    status: tenant.status,
    plan: tenant.plan,
    ownerDisplayName: owner?.displayName || null,
    ownerUsername: owner?.username || null,
    memberCount: tenant._count.memberships,
    bookCount: tenant._count.books,
    storageBytes: Number(tenant.storageUsedBytes),
    createdAt: tenant.createdAt.toISOString(),
    updatedAt: tenant.updatedAt.toISOString(),
    suspendedAt: tenant.suspendedAt?.toISOString() || null,
    archivedAt: tenant.archivedAt?.toISOString() || null,
  };
}

export async function tenantDetailDTO(tenant: TenantWithSummary) {
  const usage = await getTenantUsage(tenant.id);
  return {
    ...tenantSummaryDTO(tenant),
    suspendedReason: tenant.suspendedReason,
    internalNotes: tenant.internalNotes || "",
    notes: tenant.internalNotes || "",
    quotas: tenantQuotaDTO(tenant),
    usage,
    capabilities: [
      "EDIT_TENANT",
      "CHANGE_STATUS",
      "MANAGE_MEMBERS",
      "MANAGE_INVITATIONS",
      "VIEW_AUDIT",
      "IMPERSONATE",
    ],
  };
}

export const PLAN_DEFAULTS: Record<
  Tenant["plan"],
  { maxMembers: number; maxBooks: number; maxStorageBytes: bigint }
> = {
  FREE: { maxMembers: 3, maxBooks: 25, maxStorageBytes: 500n * 1024n * 1024n },
  STANDARD: { maxMembers: 5, maxBooks: 100, maxStorageBytes: 2n * 1024n * 1024n * 1024n },
  PREMIUM: { maxMembers: 10, maxBooks: 1000, maxStorageBytes: 10n * 1024n * 1024n * 1024n },
  ENTERPRISE: {
    maxMembers: 100,
    maxBooks: 10_000,
    maxStorageBytes: 100n * 1024n * 1024n * 1024n,
  },
};

export async function findTenantSummaryOrNull(id: string) {
  return prisma.tenant.findUnique({ where: { id }, include: tenantSummaryInclude });
}
