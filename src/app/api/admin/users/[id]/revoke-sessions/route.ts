import { requirePlatformAdmin } from "@/lib/admin-auth";
import { handleError, jsonError, ok } from "@/lib/api";
import { requestMetadata } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/tenancy";
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) { const auth = await requirePlatformAdmin(); if (auth.response) return auth.response; try { const { id } = await params; const user = await prisma.user.findUnique({ where: { id } }); if (!user) return jsonError("کاربر پیدا نشد.", 404); const result = await prisma.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } }); await writeAudit({ context: auth.context, action: "USER.SESSIONS_REVOKED", targetType: "User", targetId: id, metadata: { count: result.count }, ...requestMetadata(request) }); return ok({ revoked: result.count }); } catch (error) { return handleError(error); } }
