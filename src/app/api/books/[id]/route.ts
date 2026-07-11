import { NextRequest } from "next/server";
import { prisma, notDeleted } from "@/lib/db";
import { ok, requireAuth, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { bookUpdateSchema } from "@/lib/validation";
import { serializeBookDetail } from "@/lib/serialize";

type Ctx = { params: Promise<{ id: string }> };

const bookDetailInclude = {
  group: true,
  pages: { orderBy: { index: "asc" as const } },
  readings: {
    where: notDeleted,
    orderBy: { createdAt: "asc" as const },
    include: { reader: true },
  },
};

// GET /api/books/[id] — full detail (pages + readings), used by edit B3, readings B4, player.
export async function GET(_req: NextRequest, { params }: Ctx) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const { id } = await params;
    const book = await prisma.book.findFirst({
      where: { id, ...notDeleted },
      include: bookDetailInclude,
    });
    if (!book) return jsonError(NOT_FOUND, 404);
    return ok(serializeBookDetail(book));
  } catch (err) {
    return handleError(err);
  }
}

// PATCH /api/books/[id] — name/description/sortOrder.
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const data = bookUpdateSchema.parse(body);
    const existing = await prisma.book.findFirst({ where: { id, ...notDeleted } });
    if (!existing) return jsonError(NOT_FOUND, 404);
    const book = await prisma.book.update({
      where: { id },
      data,
      include: bookDetailInclude,
    });
    return ok(serializeBookDetail(book));
  } catch (err) {
    return handleError(err);
  }
}

// DELETE /api/books/[id] — soft delete.
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const { id } = await params;
    const existing = await prisma.book.findFirst({ where: { id, ...notDeleted } });
    if (!existing) return jsonError(NOT_FOUND, 404);
    await prisma.book.update({ where: { id }, data: { deletedAt: new Date() } });
    return ok({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
