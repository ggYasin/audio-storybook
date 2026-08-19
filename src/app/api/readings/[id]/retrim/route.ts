import { NextRequest } from "next/server";
import { prisma, notDeleted, serializableTransaction } from "@/lib/db";
import { ok, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { saveMedia, deleteMedia } from "@/lib/media";
import { serializeReadingDetail } from "@/lib/reading-serialize";
import { readingCreateSchema } from "@/lib/validation";
import { readingDetailInclude } from "@/lib/book-query";
import { deriveSpreadCuesFromLegacy, isReadyCueTimeline, replaceSpreadCues } from "@/lib/cues";
import { refreshBookPublicationStatus } from "@/lib/spreads";
import { requireTenantAccess } from "@/lib/tenant-api";
import {
  deleteAccountedTenantMedia,
  tenantMediaPathsByteSize,
} from "@/lib/media-quota";
import { reserveTenantStorage } from "@/lib/tenancy";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/readings/[id]/retrim — replace the audio with a freshly-trimmed file (multipart):
//   fields: audio (File), durationSec, syncPoints (JSON, already shifted client-side).
// The client trims and re-shifts sync points relative to the new start, then uploads both.
export async function POST(req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const reading = await prisma.reading.findFirst({
      where: { id, tenantId, ...notDeleted },
      select: { id: true },
    });
    if (!reading) return jsonError(NOT_FOUND, 404);

    const form = await req.formData();
    const audio = form.get("audio");
    if (!(audio instanceof File)) return jsonError("فایل صوتی ارسال نشد.", 400);

    const syncRaw = form.get("syncPoints");
    const parsed = readingCreateSchema.pick({ durationSec: true, syncPoints: true }).parse({
      durationSec: form.get("durationSec"),
      syncPoints: typeof syncRaw === "string" && syncRaw ? JSON.parse(syncRaw) : [],
    });

    const newAudioPath = await saveMedia(tenantId, "audio", audio);
    const stagedBytes = await tenantMediaPathsByteSize(tenantId, [newAudioPath]);

    let result;
    try {
      result = await serializableTransaction(async (tx) => {
        const current = await tx.reading.findFirst({
          where: { id, tenantId, ...notDeleted },
          include: {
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
        if (!current) return null;
        await reserveTenantStorage(tx, tenantId, stagedBytes);
        const cues = deriveSpreadCuesFromLegacy(current.book.spreads, parsed.syncPoints);
        const ready = isReadyCueTimeline(current.book.spreads, cues, parsed.durationSec);
        await tx.reading.update({
          where: { id, tenantId },
          data: {
            audioPath: newAudioPath,
            durationSec: parsed.durationSec,
            timingStatus: ready ? "READY" : "DRAFT",
            timedLayoutRevision: current.book.layoutRevision,
          },
        });
        await tx.syncPoint.deleteMany({ where: { tenantId, readingId: id } });
        if (parsed.syncPoints.length > 0) {
          await tx.syncPoint.createMany({
            data: parsed.syncPoints.map((sp) => ({
              tenantId,
              readingId: id,
              pageIndex: sp.pageIndex,
              timeSec: sp.timeSec,
            })),
          });
        }
        await replaceSpreadCues(tx, tenantId, id, current.book.spreads, cues);
        await tx.book.update({
          where: { id: current.bookId, tenantId },
          data: { contentRevision: { increment: 1 } },
        });
        await refreshBookPublicationStatus(tx, tenantId, current.bookId);
        return {
          oldAudioPath: current.audioPath,
          reading: await tx.reading.findFirstOrThrow({
            where: { id, tenantId },
            include: readingDetailInclude,
          }),
        };
      });
    } catch (error) {
      await deleteMedia(tenantId, newAudioPath);
      throw error;
    }

    if (!result) {
      await deleteMedia(tenantId, newAudioPath);
      return jsonError(NOT_FOUND, 404);
    }
    const oldAudioStillReferenced = await prisma.reading.findFirst({
      where: { tenantId, audioPath: result.oldAudioPath, id: { not: id }, ...notDeleted },
      select: { id: true },
    });
    if (!oldAudioStillReferenced) await deleteAccountedTenantMedia(tenantId, [result.oldAudioPath]);
    return ok(serializeReadingDetail(result.reading));
  } catch (err) {
    return handleError(err);
  }
}
