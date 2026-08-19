import { NextRequest } from "next/server";
import { prisma, notDeleted, orderedTransaction } from "@/lib/db";
import { ok, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { bookUpdateSchema } from "@/lib/validation";
import { serializeBookDetail } from "@/lib/serialize";
import { bookDetailInclude } from "@/lib/book-query";
import { ApiError } from "@/lib/api";
import { assertBookRevision, expectedRevision, revisionHeaders } from "@/lib/revisions";
import { requireTenantAccess } from "@/lib/tenant-api";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/books/[id] — full detail (pages + readings), used by edit B3, readings B4, player.
export async function GET(_req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess();
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const book = await prisma.book.findFirst({
      where: { id, tenantId, ...notDeleted },
      include: bookDetailInclude,
    });
    if (!book) return jsonError(NOT_FOUND, 404);
    return ok(serializeBookDetail(book), { headers: revisionHeaders(book.contentRevision) });
  } catch (err) {
    return handleError(err);
  }
}

// PATCH /api/books/[id] — name/description/sortOrder.
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const { expectedRevision: bodyRevision, ...data } = bookUpdateSchema.parse(body);
    const expected = expectedRevision(req, bodyRevision);
    const book = await orderedTransaction(`tenant:${tenantId}:book-pages:${id}`, async (tx) => {
      const existing = await tx.book.findFirst({
        where: { id, tenantId, ...notDeleted },
        include: { _count: { select: { pages: true } } },
      });
      if (!existing) return null;
      assertBookRevision(existing.contentRevision, expected);
      if (data.pageMode && data.pageMode !== existing.pageMode && existing._count.pages > 0) {
        throw new ApiError("پس از افزودن صفحه نمی‌توان نوع عکس‌های کتاب را تغییر داد.", 422);
      }
      return tx.book.update({
        where: { id, tenantId },
        data: {
          ...data,
          contentRevision: { increment: 1 },
          ...(data.pageMode && data.pageMode !== existing.pageMode
            ? { layoutRevision: { increment: 1 }, publicationStatus: "DRAFT" as const }
            : {}),
        },
        include: bookDetailInclude,
      });
    });
    if (!book) return jsonError(NOT_FOUND, 404);
    return ok(serializeBookDetail(book), { headers: revisionHeaders(book.contentRevision) });
  } catch (err) {
    return handleError(err);
  }
}

// DELETE /api/books/[id] — soft delete.
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const existing = await prisma.book.findFirst({ where: { id, tenantId, ...notDeleted } });
    if (!existing) return jsonError(NOT_FOUND, 404);
    await prisma.book.update({ where: { id, tenantId }, data: { deletedAt: new Date() } });
    return ok({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
