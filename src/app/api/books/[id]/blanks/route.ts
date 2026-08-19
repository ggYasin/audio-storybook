import { NextRequest } from "next/server";
import { ApiError, handleError, jsonError, NOT_FOUND, ok } from "@/lib/api";
import { bookDetailInclude } from "@/lib/book-query";
import { notDeleted, orderedTransaction, prisma } from "@/lib/db";
import { assertBookRevision, expectedRevision, revisionHeaders } from "@/lib/revisions";
import { serializeBookDetail } from "@/lib/serialize";
import { rebuildBookSpreads } from "@/lib/spreads";
import { blankPageCreateSchema } from "@/lib/validation";
import { requireTenantAccess } from "@/lib/tenant-api";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/books/[id]/blanks — insert a persistent alignment blank before one logical item.
export async function POST(req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const body = blankPageCreateSchema.parse(await req.json().catch(() => ({})));
    const expected = expectedRevision(req, body.expectedRevision);
    const result = await orderedTransaction(`tenant:${tenantId}:book-pages:${id}`, async (tx) => {
      const book = await tx.book.findFirst({ where: { id, tenantId, ...notDeleted } });
      if (!book) return "missing" as const;
      assertBookRevision(book.contentRevision, expected);
      if (book.pageMode !== "SINGLE_PAGE") {
        throw new ApiError("صفحهٔ خالی فقط برای کتاب‌های تک‌صفحه‌ای قابل افزودن است.", 422);
      }

      const pages = await tx.page.findMany({
        where: {
          tenantId,
          bookId: id,
          OR: [{ kind: "IMAGE" }, { blankRole: "ALIGNMENT" }],
        },
        orderBy: { index: "asc" },
      });
      const targetIndex = body.beforePageId
        ? pages.findIndex((page) => page.id === body.beforePageId)
        : pages.length;
      if (targetIndex < 0) throw new ApiError("جای صفحهٔ خالی پیدا نشد.", 422);

      const blank = await tx.page.create({
        data: {
          tenantId,
          bookId: id,
          index: Math.max(-1, ...pages.map((page) => page.index)) + 100,
          kind: "BLANK",
          blankRole: "ALIGNMENT",
          imagePath: null,
          side: "RIGHT",
        },
      });
      const order = pages.map((page) => page.id);
      order.splice(targetIndex, 0, blank.id);
      await rebuildBookSpreads(tx, tenantId, id, { order });
      return "ok" as const;
    });
    if (result === "missing") return jsonError(NOT_FOUND, 404);

    const updated = await prisma.book.findFirstOrThrow({
      where: { id, tenantId },
      include: bookDetailInclude,
    });
    return ok(serializeBookDetail(updated), {
      status: 201,
      headers: revisionHeaders(updated.contentRevision),
    });
  } catch (error) {
    return handleError(error);
  }
}
