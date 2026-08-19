import { NextRequest } from "next/server";
import { prisma, notDeleted, orderedTransaction } from "@/lib/db";
import { ok, requireAuth, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { bookCreateSchema } from "@/lib/validation";
import { serializeBookDetail, serializeStoryLibraryItem } from "@/lib/serialize";
import { DEFAULT_THEME_KEY } from "@/lib/themes";
import { bookDetailInclude } from "@/lib/book-query";
import { revisionHeaders } from "@/lib/revisions";

// GET /api/books — the flat parent story library (worlds remain an invisible placement detail).
export async function GET() {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const books = await prisma.book.findMany({
      where: { ...notDeleted, group: notDeleted },
      orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
      include: {
        group: true,
        _count: {
          select: {
            pages: { where: { kind: "IMAGE" } },
            spreads: true,
            readings: { where: notDeleted },
          },
        },
      },
    });
    return ok(
      books.map((book) =>
        serializeStoryLibraryItem(
          book,
          book._count.pages,
          book._count.readings,
          book._count.spreads,
        ),
      ),
    );
  } catch (err) {
    return handleError(err);
  }
}

// POST /api/books — quick-create a story; a world is chosen automatically when omitted.
export async function POST(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => ({}));
    const { name, description, groupId: requestedGroupId, pageMode } =
      bookCreateSchema.parse(body);

    const book = await orderedTransaction("book-display-order", async (tx) => {
      let group = requestedGroupId
        ? await tx.group.findFirst({ where: { id: requestedGroupId, ...notDeleted } })
        : await tx.group.findFirst({
            where: notDeleted,
            orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          });
      if (requestedGroupId && !group) return null;
      if (!group) {
        group = await tx.group.create({
          data: { name: "قصه‌های من", theme: DEFAULT_THEME_KEY, sortOrder: 0 },
        });
      }
      const max = await tx.book.aggregate({
        where: { groupId: group.id, ...notDeleted },
        _max: { sortOrder: true },
      });
      return tx.book.create({
        data: {
          name,
          description,
          groupId: group.id,
          pageMode,
          sortOrder: (max._max.sortOrder ?? -1) + 1,
        },
        include: bookDetailInclude,
      });
    });
    if (!book) return jsonError(NOT_FOUND, 404);
    return ok(serializeBookDetail(book), {
      status: 201,
      headers: revisionHeaders(book.contentRevision),
    });
  } catch (err) {
    return handleError(err);
  }
}
