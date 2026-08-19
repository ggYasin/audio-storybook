import { NextRequest } from "next/server";
import { prisma, notDeleted, serializableTransaction } from "@/lib/db";
import { ok, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { readingUpdateSchema } from "@/lib/validation";
import { serializeReadingDetail } from "@/lib/reading-serialize";
import { readingDetailInclude } from "@/lib/book-query";
import {
  deriveSpreadCuesFromLegacy,
  isReadyCueTimeline,
  legacySyncPointsFromCues,
  replaceSpreadCues,
} from "@/lib/cues";
import { assertBookRevision, expectedRevision } from "@/lib/revisions";
import { refreshBookPublicationStatus } from "@/lib/spreads";
import { requireTenantAccess } from "@/lib/tenant-api";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/readings/[id] — reading detail with sync points (for player + editors).
export async function GET(_req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess();
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const reading = await prisma.reading.findFirst({
      where: { id, tenantId, ...notDeleted },
      include: readingDetailInclude,
    });
    if (!reading) return jsonError(NOT_FOUND, 404);
    return ok(serializeReadingDetail(reading));
  } catch (err) {
    return handleError(err);
  }
}

// PATCH /api/readings/[id] — update reader and/or sync points and/or duration (JSON).
// Used by the timestamp editor («زمان صفحه‌ها») and reader reassignment.
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const data = readingUpdateSchema.parse(body);
    const expected = expectedRevision(req, data.expectedRevision);

    const result = await serializableTransaction(async (tx) => {
      const current = await tx.reading.findFirst({
        where: { id, tenantId, ...notDeleted },
        include: {
          spreadCues: true,
          book: {
            include: {
              spreads: {
                orderBy: { index: "asc" },
                include: { pages: { orderBy: { index: "asc" } } },
              },
            },
          },
        },
      });
      if (!current) return { kind: "reading-missing" as const };
      assertBookRevision(current.book.contentRevision, expected);
      if (
        data.readerId &&
        !(await tx.readerProfile.findFirst({
          where: { id: data.readerId, tenantId, ...notDeleted },
        }))
      ) {
        return { kind: "reader-missing" as const };
      }

      const nextDuration = data.durationSec ?? current.durationSec;
      const submittedCues = data.cues
        ? data.cues
        : data.syncPoints
          ? deriveSpreadCuesFromLegacy(current.book.spreads, data.syncPoints)
          : undefined;
      const legacy = data.cues
        ? legacySyncPointsFromCues(current.book.spreads, data.cues)
        : data.syncPoints;
      const currentCues = current.spreadCues.flatMap((cue) =>
        cue.spreadId ? [{ spreadId: cue.spreadId, timeSec: cue.timeSec }] : [],
      );
      const timingChanged = submittedCues !== undefined || data.durationSec !== undefined;
      const ready = timingChanged
        ? isReadyCueTimeline(
            current.book.spreads,
            submittedCues ?? currentCues,
            nextDuration,
          )
        : false;
      await tx.reading.update({
        where: { id, tenantId },
        data: {
          ...(data.readerId ? { readerId: data.readerId } : {}),
          ...(data.durationSec !== undefined ? { durationSec: data.durationSec } : {}),
          ...(timingChanged
            ? {
                timingStatus: ready ? ("READY" as const) : ("DRAFT" as const),
                timedLayoutRevision: current.book.layoutRevision,
              }
            : {}),
        },
      });
      if (legacy) {
        // Replace the full sync-point set atomically.
        await tx.syncPoint.deleteMany({ where: { tenantId, readingId: id } });
        if (legacy.length > 0) {
          await tx.syncPoint.createMany({
            data: legacy.map((sp) => ({
              tenantId,
              readingId: id,
              pageIndex: sp.pageIndex,
              timeSec: sp.timeSec,
            })),
          });
        }
      }
      if (submittedCues) {
        await replaceSpreadCues(tx, tenantId, id, current.book.spreads, submittedCues);
      }
      await tx.book.update({
        where: { id: current.bookId, tenantId },
        data: { contentRevision: { increment: 1 } },
      });
      await refreshBookPublicationStatus(tx, tenantId, current.bookId);
      return {
        kind: "ok" as const,
        reading: await tx.reading.findFirstOrThrow({
          where: { id, tenantId },
          include: readingDetailInclude,
        }),
      };
    });

    if (result.kind === "reading-missing") return jsonError(NOT_FOUND, 404);
    if (result.kind === "reader-missing") return jsonError("راوی پیدا نشد.", 404);
    return ok(serializeReadingDetail(result.reading));
  } catch (err) {
    return handleError(err);
  }
}

// DELETE /api/readings/[id] — soft delete.
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const reading = await prisma.reading.findFirst({
      where: { id, tenantId, ...notDeleted },
    });
    if (!reading) return jsonError(NOT_FOUND, 404);
    await serializableTransaction(async (tx) => {
      await tx.reading.update({
        where: { id, tenantId },
        data: { deletedAt: new Date() },
      });
      await tx.book.update({
        where: { id: reading.bookId, tenantId },
        data: { contentRevision: { increment: 1 } },
      });
      await refreshBookPublicationStatus(tx, tenantId, reading.bookId);
    });
    return ok({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
