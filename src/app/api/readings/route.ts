import { NextRequest } from "next/server";
import { prisma, notDeleted, serializableTransaction } from "@/lib/db";
import { ApiError, ok, requireAuth, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { readingCreateSchema } from "@/lib/validation";
import { saveMedia } from "@/lib/media";
import { serializeReadingDetail } from "@/lib/reading-serialize";
import { readingDetailInclude } from "@/lib/book-query";
import {
  deriveSpreadCuesFromLegacy,
  isReadyCueTimeline,
  legacySyncPointsFromCues,
  replaceSpreadCues,
} from "@/lib/cues";

// POST /api/readings — create a reading (supports JSON with audioPath or FormData with audio file)
export async function POST(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;

  try {
    const contentType = req.headers.get("content-type") || "";
    let bookId: string;
    let readerId: string;
    let durationSec: number;
    let syncPointsRaw: unknown;
    let cuesRaw: unknown;
    let audioPath: string | null = null;
    let audioFile: File | null = null;

    if (contentType.includes("application/json")) {
      const body = await req.json();
      bookId = body.bookId;
      readerId = body.readerId;
      durationSec = body.durationSec;
      syncPointsRaw = body.syncPoints;
      cuesRaw = body.cues;
      audioPath = body.audioPath || null;
    } else {
      const form = await req.formData();
      bookId = form.get("bookId") as string;
      readerId = form.get("readerId") as string;
      durationSec = Number(form.get("durationSec"));
      const syncRaw = form.get("syncPoints");
      syncPointsRaw = typeof syncRaw === "string" && syncRaw ? JSON.parse(syncRaw) : syncRaw;
      const cuesValue = form.get("cues");
      cuesRaw = typeof cuesValue === "string" && cuesValue ? JSON.parse(cuesValue) : cuesValue;
      audioPath = (form.get("audioPath") as string) || null;
      const file = form.get("audio");
      if (file instanceof File) audioFile = file;
    }

    const parsed = readingCreateSchema.parse({
      bookId,
      readerId,
      durationSec,
      syncPoints: Array.isArray(syncPointsRaw) ? syncPointsRaw : [],
      cues: Array.isArray(cuesRaw) ? cuesRaw : undefined,
      audioPath: audioPath || undefined,
    });

    const book = await prisma.book.findFirst({
      where: { id: parsed.bookId, ...notDeleted },
      include: {
        spreads: {
          orderBy: { index: "asc" },
          include: { pages: { orderBy: { index: "asc" } } },
        },
      },
    });
    if (!book) return jsonError(NOT_FOUND, 404);
    const reader = await prisma.readerProfile.findFirst({
      where: { id: parsed.readerId, ...notDeleted },
    });
    if (!reader) return jsonError("راوی پیدا نشد.", 404);

    let finalAudioPath = parsed.audioPath;
    if (!finalAudioPath) {
      if (!audioFile) return jsonError("فایل صوتی ارسال نشد.", 400);
      finalAudioPath = await saveMedia("audio", audioFile);
    }

    const cues = parsed.cues ?? deriveSpreadCuesFromLegacy(book.spreads, parsed.syncPoints);
    const legacySyncPoints = parsed.cues
      ? legacySyncPointsFromCues(book.spreads, cues)
      : parsed.syncPoints;
    const ready = isReadyCueTimeline(book.spreads, cues, parsed.durationSec);

    const reading = await serializableTransaction(async (tx) => {
      const currentBook = await tx.book.findUniqueOrThrow({
        where: { id: parsed.bookId },
        select: { layoutRevision: true },
      });
      if (currentBook.layoutRevision !== book.layoutRevision) {
        throw new ApiError("چیدمان کتاب تغییر کرده است؛ زمان‌بندی را دوباره بررسی کنید.", 409);
      }
      const created = await tx.reading.create({
        data: {
          bookId: parsed.bookId,
          readerId: parsed.readerId,
          audioPath: finalAudioPath,
          durationSec: parsed.durationSec,
          timedLayoutRevision: book.layoutRevision,
          timingStatus: ready ? "READY" : "DRAFT",
          syncPoints: {
            create: legacySyncPoints.map((sp) => ({
              pageIndex: sp.pageIndex,
              timeSec: sp.timeSec,
            })),
          },
        },
      });
      await replaceSpreadCues(tx, created.id, book.spreads, cues);
      await tx.book.update({
        where: { id: parsed.bookId },
        data: { contentRevision: { increment: 1 } },
      });
      return tx.reading.findUniqueOrThrow({
        where: { id: created.id },
        include: readingDetailInclude,
      });
    });

    return ok(serializeReadingDetail(reading), { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
