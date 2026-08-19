import { NextRequest } from "next/server";
import { handleError, jsonError, NOT_FOUND, ok } from "@/lib/api";
import { readingDetailInclude } from "@/lib/book-query";
import { notDeleted, serializableTransaction } from "@/lib/db";
import { serializeReadingDetail } from "@/lib/reading-serialize";
import { assertBookRevision, expectedRevision } from "@/lib/revisions";
import { assertReadyCueTimeline } from "@/lib/spreads";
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
    const result = await serializableTransaction(async (tx) => {
      const reading = await tx.reading.findFirst({
        where: { id, tenantId, ...notDeleted },
        include: {
          spreadCues: true,
          book: { include: { spreads: { orderBy: { index: "asc" } } } },
        },
      });
      if (!reading) return null;
      assertBookRevision(reading.book.contentRevision, expected);
      assertReadyCueTimeline(
        reading.book.spreads,
        reading.spreadCues.filter(
          (cue): cue is typeof cue & { spreadId: string } => cue.spreadId !== null,
        ),
        reading.durationSec,
      );
      await tx.reading.update({
        where: { id, tenantId },
        data: {
          timingStatus: "READY",
          timedLayoutRevision: reading.book.layoutRevision,
        },
      });
      await tx.book.update({
        where: { id: reading.bookId, tenantId },
        data: { contentRevision: { increment: 1 } },
      });
      return tx.reading.findFirstOrThrow({
        where: { id, tenantId },
        include: readingDetailInclude,
      });
    });
    if (!result) return jsonError(NOT_FOUND, 404);
    return ok(serializeReadingDetail(result));
  } catch (error) {
    return handleError(error);
  }
}
