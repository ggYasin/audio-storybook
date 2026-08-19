import { requireTenantAdministrator } from "@/lib/admin-auth";
import { invitationCreateSchema } from "@/lib/admin-validation";
import { handleError, jsonError, ok } from "@/lib/api";
import { normalizeUsername, requestMetadata } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { assertTenantInvitationCapacity, createOpaqueToken, normalizeEmail, TenantOperationError, writeAudit } from "@/lib/tenancy";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: tenantId } = await params; const auth = await requireTenantAdministrator(tenantId); if (auth.response) return auth.response;
  try { const url = new URL(request.url); const page = Math.max(1, Number(url.searchParams.get("page")) || 1); const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize")) || 50));
    const where = { tenantId }; const [items, total] = await Promise.all([prisma.tenantInvitation.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }), prisma.tenantInvitation.count({ where })]);
    return ok({ items: items.map((invite) => ({ id: invite.id, tenantId, username: invite.invitedUsername, displayName: invite.invitedDisplayName, role: invite.role, status: invite.status, expiresAt: invite.expiresAt.toISOString(), createdAt: invite.createdAt.toISOString(), revokedAt: invite.revokedAt?.toISOString() ?? null })), pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
  } catch (error) { return handleError(error); }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: tenantId } = await params; const auth = await requireTenantAdministrator(tenantId); if (auth.response) return auth.response;
  try { const body = invitationCreateSchema.parse(await request.json().catch(() => ({}))); const tenant = await prisma.tenant.findUnique({ where: { id: tenantId } }); if (!tenant || tenant.status !== "ACTIVE") return jsonError("فضای کاری فعال نیست.", 423);
    if (!auth.platformAdmin && auth.context.role === "ADMIN" && (body.role === "OWNER" || body.role === "ADMIN")) return jsonError("مدیر فقط می‌تواند ویرایشگر یا مشاهده‌گر دعوت کند.", 403);
    const { token, tokenHash } = createOpaqueToken(); const expiresAt = new Date(Date.now() + body.expiresInDays * 86400000);
    const invitation = await prisma.$transaction(async (tx) => { await assertTenantInvitationCapacity(tx, tenantId); const existingMembership = await tx.tenantMembership.findUnique({ where: { tenantId_userId: { tenantId, userId: (await tx.user.findUnique({ where: { normalizedUsername: normalizeUsername(body.username) }, select: { id: true } }))?.id || "__missing__" } } }); if (existingMembership?.status === "ACTIVE") throw new TenantOperationError("این کاربر از قبل عضو این فضا است.", 409, "ALREADY_MEMBER"); await tx.tenantInvitation.updateMany({ where: { tenantId, invitedUsername: normalizeUsername(body.username), status: "PENDING" }, data: { status: "REVOKED", revokedAt: new Date() } }); return tx.tenantInvitation.create({ data: { tenantId, invitedUsername: normalizeUsername(body.username), invitedDisplayName: body.displayName || null, email: body.email || null, normalizedEmail: normalizeEmail(body.email), role: body.role, tokenHash, expiresAt, invitedByUserId: auth.context.userId } }); });
    await writeAudit({ context: auth.context, tenantId, action: "INVITATION.CREATED", targetType: "TenantInvitation", targetId: invitation.id, metadata: { username: invitation.invitedUsername, role: invitation.role }, ...requestMetadata(request) }); const origin = new URL(request.url).origin;
    return ok({ invitation: { id: invitation.id, tenantId, username: invitation.invitedUsername, displayName: invitation.invitedDisplayName, role: invitation.role, status: invitation.status, expiresAt: invitation.expiresAt.toISOString(), createdAt: invitation.createdAt.toISOString() }, inviteUrl: `${origin}/invite/${token}` }, { status: 201 });
  } catch (error) { return handleError(error); }
}

