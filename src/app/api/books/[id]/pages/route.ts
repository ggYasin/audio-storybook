import { NextRequest } from "next/server";
import { prisma, notDeleted } from "@/lib/db";
import { ok, requireAuth, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { saveMedia } from "@/lib/media";
import { pageReorderSchema } from "@/lib/validation";
import { serializeBookDetail } from "@/lib/serialize";
import { remapBookSyncPoints } from "@/lib/pageedit";

type Ctx = { params: Promise<{ id: string }> };

const bookDetailInclude = {
  group: true,
  pages: { orderBy: { index: "asc" as const } },
  readings: { where: notDeleted, orderBy: { createdAt: "asc" as const }, include: { reader: true } },
};

// POST /api/books/[id]/pages — append one or more page images (multipart, field "files").
export async function POST(req: NextRequest, { params }: Ctx) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const { id } = await params;
    const book = await prisma.book.findFirst({ where: { id, ...notDeleted } });
    if (!book) return jsonError(NOT_FOUND, 404);

    const form = await req.formData();
    const files = form.getAll("files").filter((f): f is File => f instanceof File);
    if (files.length === 0) return jsonError("تصویری ارسال نشد.", 400);

    const max = await prisma.page.aggregate({ where: { bookId: id }, _max: { index: true } });
    let nextIndex = (max._max.index ?? -1) + 1;

    for (const file of files) {
      const imagePath = await saveMedia("pages", file);
      await prisma.page.create({ data: { bookId: id, imagePath, index: nextIndex } });
      nextIndex += 1;
    }

    const updated = await prisma.book.findFirst({ where: { id }, include: bookDetailInclude });
    return ok(serializeBookDetail(updated!));
  } catch (err) {
    return handleError(err);
  }
}

// PATCH /api/books/[id]/pages — reorder pages (body: {order:[pageId,...]} in new RTL order).
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const { id } = await params;
    const book = await prisma.book.findFirst({ where: { id, ...notDeleted } });
    if (!book) return jsonError(NOT_FOUND, 404);

    const body = await req.json().catch(() => ({}));
    const { order } = pageReorderSchema.parse(body);

    // Map each page's OLD index to its NEW index so sync points can follow the move.
    const current = await prisma.page.findMany({ where: { bookId: id }, select: { id: true, index: true } });
    const oldIndexById = new Map(current.map((p) => [p.id, p.index]));
    const oldToNew = new Map<number, number>();
    order.forEach((pageId, newIndex) => {
      const oldIndex = oldIndexById.get(pageId);
      if (oldIndex !== undefined) oldToNew.set(oldIndex, newIndex);
    });

    await prisma.$transaction(async (tx) => {
      // Two-phase to avoid unique([bookId,index]) collisions: park at negative indices, then set.
      for (const [i, pageId] of order.entries()) {
        await tx.page.updateMany({ where: { id: pageId, bookId: id }, data: { index: -(i + 1) } });
      }
      for (const [i, pageId] of order.entries()) {
        await tx.page.updateMany({ where: { id: pageId, bookId: id }, data: { index: i } });
      }
      // Follow each reading's timestamps to the pages' new positions.
      await remapBookSyncPoints(tx, id, (old) => oldToNew.get(old) ?? old);
    });

    const updated = await prisma.book.findFirst({ where: { id }, include: bookDetailInclude });
    return ok(serializeBookDetail(updated!));
  } catch (err) {
    return handleError(err);
  }
}
