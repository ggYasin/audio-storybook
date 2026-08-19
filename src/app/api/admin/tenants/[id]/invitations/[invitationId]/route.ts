import { requireTenantAdministrator } from "@/lib/admin-auth";
import { handleError, jsonError, ok } from "@/lib/api";
import { requestMetadata } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { writeAudit } from "@/lib/tenancy";
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string; invitationId: string }> }) { const { id: tenantId, invitationId } = await params; const auth = await requireTenantAdministrator(tenantId); if (auth.response) return auth.response; try { const invitation = await prisma.tenantInvitation.findFirst({ where: { id: invitationId, tenantId, status: "PENDING" } }); if (!invitation) return jsonError("دعوت فعال پیدا نشد.", 404); await prisma.tenantInvitation.update({ where: { id: invitationId }, data: { status: "REVOKED", revokedAt: new Date() } }); await writeAudit({ context: auth.context, tenantId, action: "INVITATION.REVOKED", targetType: "TenantInvitation", targetId: invitationId, ...requestMetadata(request) }); return ok({ ok: true }); } catch (error) { return handleError(error); } }

