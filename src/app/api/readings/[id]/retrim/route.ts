import { NextRequest } from "next/server";
import { prisma, notDeleted, serializableTransaction } from "@/lib/db";
import { ok, requireAuth, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { saveMedia, deleteMedia } from "@/lib/media";
import { serializeReadingDetail } from "@/lib/reading-serialize";
import { readingCreateSchema } from "@/lib/validation";

type Ctx = { params: Promise<{ id: string }> };

const detailInclude = {
  reader: true,
  syncPoints: { orderBy: { pageIndex: "asc" as const } },
  book: { include: { _count: { select: { pages: true } } } },
};

// POST /api/readings/[id]/retrim — replace the audio with a freshly-trimmed file (multipart):
//   fields: audio (File), durationSec, syncPoints (JSON, already shifted client-side).
// The client trims and re-shifts sync points relative to the new start, then uploads both.
export async function POST(req: NextRequest, { params }: Ctx) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const { id } = await params;
    const reading = await prisma.reading.findFirst({ where: { id, ...notDeleted } });
    if (!reading) return jsonError(NOT_FOUND, 404);

    const form = await req.formData();
    const audio = form.get("audio");
    if (!(audio instanceof File)) return jsonError("فایل صوتی ارسال نشد.", 400);

    const syncRaw = form.get("syncPoints");
    const parsed = readingCreateSchema.pick({ durationSec: true, syncPoints: true }).parse({
      durationSec: form.get("durationSec"),
      syncPoints: typeof syncRaw === "string" && syncRaw ? JSON.parse(syncRaw) : [],
    });

    const newAudioPath = await saveMedia("audio", audio);
    const oldAudioPath = reading.audioPath;

    await serializableTransaction(async (tx) => {
      await tx.reading.update({
        where: { id },
        data: { audioPath: newAudioPath, durationSec: parsed.durationSec },
      });
      await tx.syncPoint.deleteMany({ where: { readingId: id } });
      if (parsed.syncPoints.length > 0) {
        await tx.syncPoint.createMany({
          data: parsed.syncPoints.map((sp) => ({
            readingId: id,
            pageIndex: sp.pageIndex,
            timeSec: sp.timeSec,
          })),
        });
      }
    });

    await deleteMedia(oldAudioPath);
    const updated = await prisma.reading.findFirst({ where: { id }, include: detailInclude });
    return ok(serializeReadingDetail(updated!));
  } catch (err) {
    return handleError(err);
  }
}
