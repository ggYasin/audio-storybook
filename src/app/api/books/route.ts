import { NextRequest } from "next/server";
import { prisma, notDeleted } from "@/lib/db";
import { ok, requireAuth, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { bookCreateSchema } from "@/lib/validation";
import { serializeBookDetail } from "@/lib/serialize";

const bookDetailInclude = {
  group: true,
  pages: { orderBy: { index: "asc" as const } },
  readings: {
    where: notDeleted,
    orderBy: { createdAt: "asc" as const },
    include: { reader: true },
  },
};

// POST /api/books — create an (empty) book inside a group.
export async function POST(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => ({}));
    const { name, description, groupId } = bookCreateSchema.parse(body);

    const group = await prisma.group.findFirst({ where: { id: groupId, ...notDeleted } });
    if (!group) return jsonError(NOT_FOUND, 404);

    const max = await prisma.book.aggregate({
      where: { groupId, ...notDeleted },
      _max: { sortOrder: true },
    });
    const book = await prisma.book.create({
      data: { name, description, groupId, sortOrder: (max._max.sortOrder ?? 0) + 1 },
      include: bookDetailInclude,
    });
    return ok(serializeBookDetail(book), { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
