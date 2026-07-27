import { NextRequest } from "next/server";
import { orderedTransaction, prisma } from "@/lib/db";
import { ok, requireAuth, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { deleteMedia } from "@/lib/media";
import { remapBookSyncPoints } from "@/lib/pageedit";

type Ctx = { params: Promise<{ id: string }> };

// DELETE /api/pages/[id] — remove a page image and re-compact the remaining page indices.
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const { id } = await params;
    const page = await prisma.page.findUnique({ where: { id } });
    if (!page) return jsonError(NOT_FOUND, 404);

    const bookId = page.bookId;
    const deletedIndex = page.index;

    await orderedTransaction(`book-pages:${bookId}`, async (tx) => {
      await tx.page.delete({ where: { id } });

      // Re-compact indices so pages stay 0..n-1 with no gaps.
      const remaining = await tx.page.findMany({ where: { bookId }, orderBy: { index: "asc" } });
      for (const [i, p] of remaining.entries()) {
        await tx.page.update({ where: { id: p.id }, data: { index: -(i + 1) } });
      }
      for (const [i, p] of remaining.entries()) {
        await tx.page.update({ where: { id: p.id }, data: { index: i } });
      }

      // Keep every reading's sync points aligned: drop the deleted page, shift later pages down.
      await remapBookSyncPoints(tx, bookId, (old) =>
        old === deletedIndex ? null : old > deletedIndex ? old - 1 : old,
      );
    });

    await deleteMedia(page.imagePath);
    return ok({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
