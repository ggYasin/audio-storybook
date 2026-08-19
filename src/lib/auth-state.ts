import { prisma } from "./db";
import { sessionCapabilities, type SessionContext } from "./auth";

export async function authStateDTO(context: SessionContext) {
  const [memberships, session] = await Promise.all([
    prisma.tenantMembership.findMany({
      where: { userId: context.userId },
      include: { tenant: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.authSession.findUnique({
      where: { id: context.sessionId },
      include: { actorUser: true, activeTenant: true },
    }),
  ]);
  const activeMembership = memberships.find(
    (membership) => membership.tenantId === context.activeTenantId,
  );
  return {
    user: {
      id: context.userId,
      username: context.username,
      displayName: context.displayName,
      isSuperAdmin: context.isSuperAdmin && !context.actorUserId,
    },
    activeTenant: session?.activeTenant
      ? {
          id: session.activeTenant.id,
          slug: session.activeTenant.slug,
          name: session.activeTenant.name,
          status: session.activeTenant.status,
          suspendedReason: session.activeTenant.suspendedReason,
          plan: session.activeTenant.plan,
          role: context.role,
        }
      : null,
    memberships: memberships.map((membership) => ({
      id: membership.id,
      role: membership.role,
      status: membership.status,
      tenant: {
        id: membership.tenant.id,
        slug: membership.tenant.slug,
        name: membership.tenant.name,
        status: membership.tenant.status,
        plan: membership.tenant.plan,
        suspendedReason: membership.tenant.suspendedReason,
      },
      selected: membership.id === activeMembership?.id,
    })),
    session: {
      id: context.sessionId,
      expiresAt: context.expiresAt.toISOString(),
    },
    impersonation:
      context.actorUserId && session?.actorUser
        ? {
            actor: {
              id: session.actorUser.id,
              username: session.actorUser.username,
              displayName: session.actorUser.displayName,
            },
            tenantId: context.activeTenantId,
            startedAt: session.createdAt.toISOString(),
            expiresAt: session.expiresAt.toISOString(),
          }
        : null,
    capabilities: sessionCapabilities(context),
  };
}
