import type { Prisma, PrismaClient } from "@prisma/client";

type Tx = Prisma.TransactionClient | PrismaClient;

/**
 * Remap every reading's sync points for a book when its pages change position, so timestamps stay
 * attached to the right page (fixes silent drift on page delete/reorder). `mapIndex` maps an old
 * page index to its new index, or returns null to drop that page's points (deletion). Rewrites the
 * sync-point set atomically (delete + recreate) to avoid unique([readingId,pageIndex]) collisions.
 */
export async function remapBookSyncPoints(
  tx: Tx,
  tenantId: string,
  bookId: string,
  mapIndex: (oldIndex: number) => number | null,
): Promise<void> {
  const readings = await tx.reading.findMany({
    where: { tenantId, bookId },
    select: { id: true },
  });
  const readingIds = readings.map((r) => r.id);
  if (readingIds.length === 0) return;

  const points = await tx.syncPoint.findMany({
    where: { tenantId, readingId: { in: readingIds } },
  });
  if (points.length === 0) return;

  const remapped = points
    .map((sp) => {
      const next = mapIndex(sp.pageIndex);
      return next === null
        ? null
        : { tenantId, readingId: sp.readingId, pageIndex: next, timeSec: sp.timeSec };
    })
    .filter(
      (v): v is {
        tenantId: string;
        readingId: string;
        pageIndex: number;
        timeSec: number;
      } => v !== null,
    );

  await tx.syncPoint.deleteMany({ where: { tenantId, readingId: { in: readingIds } } });
  if (remapped.length > 0) {
    await tx.syncPoint.createMany({ data: remapped });
  }
}
