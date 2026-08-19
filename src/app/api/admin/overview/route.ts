import { requirePlatformAdmin } from "@/lib/admin-auth";
import { tenantSummaryDTO, tenantSummaryInclude } from "@/lib/admin-service";
import { handleError, ok } from "@/lib/api";
import { prisma } from "@/lib/db";

export async function GET() {
  const auth = await requirePlatformAdmin();
  if (auth.response) return auth.response;
  try {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [tenantCounts, users, content, storage, recentTenants, recentAudit] = await Promise.all([
      prisma.tenant.groupBy({ by: ["status"], _count: { _all: true } }),
      Promise.all([
        prisma.user.count(),
        prisma.user.count({ where: { status: "ACTIVE" } }),
        prisma.tenantInvitation.count({ where: { status: "PENDING", expiresAt: { gt: new Date() } } }),
      ]),
      Promise.all([
        prisma.book.count({ where: { deletedAt: null } }),
        prisma.book.count({ where: { deletedAt: null, publicationStatus: "PUBLISHED" } }),
        prisma.reading.count({ where: { deletedAt: null } }),
      ]),
      prisma.tenant.aggregate({ _sum: { storageUsedBytes: true } }),
      prisma.tenant.findMany({ include: tenantSummaryInclude, orderBy: { createdAt: "desc" }, take: 6 }),
      prisma.auditLog.findMany({
        include: { tenant: { select: { name: true } }, actor: { select: { username: true, displayName: true } } },
        orderBy: { createdAt: "desc" }, take: 8,
      }),
    ]);
    const count = (status: "ACTIVE" | "SUSPENDED" | "ARCHIVED") => tenantCounts.find((row) => row.status === status)?._count._all ?? 0;
    return ok({
      tenants: {
        total: tenantCounts.reduce((sum, row) => sum + row._count._all, 0), active: count("ACTIVE"),
        suspended: count("SUSPENDED"), archived: count("ARCHIVED"),
        createdLast30Days: await prisma.tenant.count({ where: { createdAt: { gte: since } } }),
      },
      users: { total: users[0], active: users[1], invited: users[2] },
      content: { books: content[0], publishedBooks: content[1], readings: content[2] },
      storageBytes: Number(storage._sum.storageUsedBytes ?? 0n),
      recentTenants: recentTenants.map(tenantSummaryDTO),
      recentAudit: recentAudit.map((event) => ({
        id: event.id, createdAt: event.createdAt.toISOString(), action: event.action, outcome: event.outcome,
        actorId: event.actorUserId, actorDisplayName: event.actor?.displayName ?? null,
        actorUsername: event.actor?.username ?? null, tenantId: event.tenantId,
        tenantName: event.tenant?.name ?? null, targetType: event.targetType, targetId: event.targetId,
        targetLabel: null, ipAddress: event.ipAddress, userAgent: event.userAgent,
        requestId: event.requestId, metadata: event.metadata,
      })),
    });
  } catch (error) { return handleError(error); }
}
