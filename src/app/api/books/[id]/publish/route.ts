import { NextRequest } from "next/server";
import { ApiError, handleError, jsonError, NOT_FOUND, ok } from "@/lib/api";
import { bookDetailInclude } from "@/lib/book-query";
import { notDeleted, orderedTransaction } from "@/lib/db";
import { assertBookRevision, expectedRevision, revisionHeaders } from "@/lib/revisions";
import { serializeBookDetail } from "@/lib/serialize";
import { publishSchema } from "@/lib/validation";
import { requireTenantAccess } from "@/lib/tenant-api";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const body = publishSchema.parse(await req.json().catch(() => ({})));
    const expected = expectedRevision(req, body.expectedRevision);
    const book = await orderedTransaction(`tenant:${tenantId}:book-pages:${id}`, async (tx) => {
      const current = await tx.book.findFirst({
        where: { id, tenantId, ...notDeleted },
        include: {
          _count: { select: { spreads: true } },
          readings: {
            where: { deletedAt: null, timingStatus: "READY" },
            select: { timedLayoutRevision: true },
          },
        },
      });
      if (!current) return null;
      assertBookRevision(current.contentRevision, expected);
      if (current._count.spreads === 0) {
        throw new ApiError("برای انتشار دست‌کم یک ورق تصویری لازم است.", 422);
      }
      if (!current.readings.some((reading) => reading.timedLayoutRevision === current.layoutRevision)) {
        throw new ApiError("دست‌کم یک خوانش باید با چیدمان فعلی زمان‌بندی و تأیید شود.", 422);
      }
      return tx.book.update({
        where: { id, tenantId },
        data:
          current.publicationStatus === "PUBLISHED"
            ? {}
            : { publicationStatus: "PUBLISHED", contentRevision: { increment: 1 } },
        include: bookDetailInclude,
      });
    });
    if (!book) return jsonError(NOT_FOUND, 404);
    return ok(serializeBookDetail(book), { headers: revisionHeaders(book.contentRevision) });
  } catch (error) {
    return handleError(error);
  }
}
