import type { Prisma } from "@prisma/client";
import { requirePlatformAdmin } from "@/lib/admin-auth";
import { handleError, ok } from "@/lib/api";
import { prisma } from "@/lib/db";

export async function GET(request: Request) {
  const auth = await requirePlatformAdmin(); if (auth.response) return auth.response;
  try {
    const url = new URL(request.url); const page = Math.max(1, Number(url.searchParams.get("page")) || 1); const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize")) || 30));
    const q = url.searchParams.get("q")?.trim(); const status = url.searchParams.get("status"); const privilege = url.searchParams.get("privilege"); const sort = url.searchParams.get("sort") || "lastLoginAt";
    const where: Prisma.UserWhereInput = { deletedAt: null, ...(status && ["ACTIVE", "SUSPENDED"].includes(status) ? { status: status as "ACTIVE" | "SUSPENDED" } : {}), ...(privilege === "SUPERADMIN" ? { isSuperAdmin: true } : privilege === "MEMBER" ? { isSuperAdmin: false } : {}), ...(q ? { OR: [{ username: { contains: q, mode: "insensitive" } }, { displayName: { contains: q, mode: "insensitive" } }] } : {}) };
    const orderBy: Prisma.UserOrderByWithRelationInput = sort === "username" ? { username: "asc" } : sort === "createdAt" ? { createdAt: "desc" } : sort === "memberships" ? { memberships: { _count: "desc" } } : { lastLoginAt: "desc" };
    const [items, total] = await Promise.all([prisma.user.findMany({ where, include: { _count: { select: { memberships: true, sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } } } } } }, orderBy, skip: (page - 1) * pageSize, take: pageSize }), prisma.user.count({ where })]);
    return ok({ items: items.map((user) => ({ id: user.id, username: user.username, displayName: user.displayName, status: user.status, isSuperAdmin: user.isSuperAdmin, membershipCount: user._count.memberships, activeSessionCount: user._count.sessions, lastLoginAt: user.lastLoginAt?.toISOString() ?? null, createdAt: user.createdAt.toISOString(), capabilities: user.id === auth.context.userId ? ["REVOKE_SESSIONS"] : ["UPDATE_USER", "REVOKE_SESSIONS"] })), pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
  } catch (error) { return handleError(error); }
}

