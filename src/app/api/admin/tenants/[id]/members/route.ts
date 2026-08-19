import { requireTenantAdministrator } from "@/lib/admin-auth";
import { handleError, jsonError, ok } from "@/lib/api";
import { prisma } from "@/lib/db";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: tenantId } = await params;
  const auth = await requireTenantAdministrator(tenantId);
  if (auth.response) return auth.response;
  try {
    const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
    if (!tenant) return jsonError("فضای کاری پیدا نشد.", 404);
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize")) || 50));
    const where = { tenantId };
    const [memberships, total] = await Promise.all([
      prisma.tenantMembership.findMany({
        where,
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
        orderBy: [{ role: "asc" }, { createdAt: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.tenantMembership.count({ where }),
    ]);
    return ok({
      items: memberships.map((membership) => {
        const targetIsHigherThanTenantAdmin =
          !auth.platformAdmin &&
          auth.context.role === "ADMIN" &&
          (membership.role === "OWNER" || membership.role === "ADMIN");
        const capabilities = targetIsHigherThanTenantAdmin
          ? []
          : [
              "EDIT_ROLE",
              "EDIT_STATUS",
              "REVOKE_SESSIONS",
              ...(auth.platformAdmin
                ? ["RESET_PASSWORD", "REVOKE_ALL_SESSIONS", "IMPERSONATE"]
                : []),
              ...(auth.context.role === "OWNER" || auth.platformAdmin
                ? ["TRANSFER_OWNERSHIP"]
                : []),
            ];
        return {
          id: membership.id,
          userId: membership.userId,
          tenantId,
          displayName: membership.user.displayName,
          username: membership.user.username,
          role: membership.role,
          status: membership.status,
          lastActiveAt: membership.user.sessions[0]?.lastSeenAt.toISOString() || null,
          createdAt: membership.createdAt.toISOString(),
          sessionCount: membership.user.sessions.length,
          capabilities,
        };
      }),
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    });
  } catch (error) {
    return handleError(error);
  }
}
