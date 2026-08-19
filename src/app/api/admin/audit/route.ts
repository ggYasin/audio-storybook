import type { Prisma } from "@prisma/client";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import { handleError, ok } from "@/lib/api";
import { prisma } from "@/lib/db";

export async function GET(request: Request) {
  const auth = await requirePlatformAdmin();
  if (auth.response) return auth.response;
  try {
    const url = new URL(request.url); const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize")) || 30));
    const q = url.searchParams.get("q")?.trim(); const outcome = url.searchParams.get("outcome");
    const from = url.searchParams.get("from"); const to = url.searchParams.get("to");
    const where: Prisma.AuditLogWhereInput = {
      ...(url.searchParams.get("tenantId") ? { tenantId: url.searchParams.get("tenantId")! } : {}),
      ...(url.searchParams.get("actorId") ? { actorUserId: url.searchParams.get("actorId")! } : {}),
      ...(url.searchParams.get("action") ? { action: { contains: url.searchParams.get("action")!, mode: "insensitive" } } : {}),
      ...(outcome && ["SUCCESS", "DENIED", "FAILED"].includes(outcome) ? { outcome: outcome as "SUCCESS" | "DENIED" | "FAILED" } : {}),
      ...(from || to ? { createdAt: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } } : {}),
      ...(q ? { OR: [{ action: { contains: q, mode: "insensitive" } }, { targetId: { contains: q } }, { actor: { username: { contains: q, mode: "insensitive" } } }, { tenant: { name: { contains: q, mode: "insensitive" } } }] } : {}),
    };
    const [items, total] = await Promise.all([
      prisma.auditLog.findMany({ where, include: { tenant: { select: { name: true } }, actor: { select: { username: true, displayName: true } } }, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
      prisma.auditLog.count({ where }),
    ]);
    return ok({ items: items.map((event) => ({ id: event.id, createdAt: event.createdAt.toISOString(), action: event.action, outcome: event.outcome, actorId: event.actorUserId, actorDisplayName: event.actor?.displayName ?? null, actorUsername: event.actor?.username ?? null, tenantId: event.tenantId, tenantName: event.tenant?.name ?? null, targetType: event.targetType, targetId: event.targetId, targetLabel: null, ipAddress: event.ipAddress, userAgent: event.userAgent, requestId: event.requestId, metadata: event.metadata })), pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
  } catch (error) { return handleError(error); }
}
