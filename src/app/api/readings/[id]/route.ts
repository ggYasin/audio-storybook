import { NextRequest } from "next/server";
import { prisma, notDeleted, serializableTransaction } from "@/lib/db";
import { ok, requireAuth, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { readingUpdateSchema } from "@/lib/validation";
import { serializeReadingDetail } from "@/lib/reading-serialize";

type Ctx = { params: Promise<{ id: string }> };

const detailInclude = {
  reader: true,
  syncPoints: { orderBy: { pageIndex: "asc" as const } },
  book: { include: { _count: { select: { pages: true } } } },
};

// GET /api/readings/[id] — reading detail with sync points (for player + editors).
export async function GET(_req: NextRequest, { params }: Ctx) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const { id } = await params;
    const reading = await prisma.reading.findFirst({
      where: { id, ...notDeleted },
      include: detailInclude,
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
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const { id } = await params;
    const reading = await prisma.reading.findFirst({ where: { id, ...notDeleted } });
    if (!reading) return jsonError(NOT_FOUND, 404);

    const body = await req.json().catch(() => ({}));
    const data = readingUpdateSchema.parse(body);

    if (data.readerId) {
      const reader = await prisma.readerProfile.findFirst({
        where: { id: data.readerId, ...notDeleted },
      });
      if (!reader) return jsonError("راوی پیدا نشد.", 404);
    }

    await serializableTransaction(async (tx) => {
      await tx.reading.update({
        where: { id },
        data: {
          ...(data.readerId ? { readerId: data.readerId } : {}),
          ...(data.durationSec !== undefined ? { durationSec: data.durationSec } : {}),
        },
      });
      if (data.syncPoints) {
        // Replace the full sync-point set atomically.
        await tx.syncPoint.deleteMany({ where: { readingId: id } });
        if (data.syncPoints.length > 0) {
          await tx.syncPoint.createMany({
            data: data.syncPoints.map((sp) => ({
              readingId: id,
              pageIndex: sp.pageIndex,
              timeSec: sp.timeSec,
            })),
          });
        }
      }
    });

    const updated = await prisma.reading.findFirst({ where: { id }, include: detailInclude });
    return ok(serializeReadingDetail(updated!));
  } catch (err) {
    return handleError(err);
  }
}

// DELETE /api/readings/[id] — soft delete.
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const { id } = await params;
    const reading = await prisma.reading.findFirst({ where: { id, ...notDeleted } });
    if (!reading) return jsonError(NOT_FOUND, 404);
    await prisma.reading.update({ where: { id }, data: { deletedAt: new Date() } });
    return ok({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
