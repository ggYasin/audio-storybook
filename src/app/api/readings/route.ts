import { NextRequest } from "next/server";
import { prisma, notDeleted } from "@/lib/db";
import { ok, requireAuth, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { readingCreateSchema } from "@/lib/validation";
import { saveMedia } from "@/lib/media";
import { serializeReadingDetail } from "@/lib/reading-serialize";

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
    let audioPath: string | null = null;
    let audioFile: File | null = null;

    if (contentType.includes("application/json")) {
      const body = await req.json();
      bookId = body.bookId;
      readerId = body.readerId;
      durationSec = body.durationSec;
      syncPointsRaw = body.syncPoints;
      audioPath = body.audioPath || null;
    } else {
      const form = await req.formData();
      bookId = form.get("bookId") as string;
      readerId = form.get("readerId") as string;
      durationSec = Number(form.get("durationSec"));
      const syncRaw = form.get("syncPoints");
      syncPointsRaw = typeof syncRaw === "string" && syncRaw ? JSON.parse(syncRaw) : syncRaw;
      audioPath = (form.get("audioPath") as string) || null;
      const file = form.get("audio");
      if (file instanceof File) audioFile = file;
    }

    const parsed = readingCreateSchema.parse({
      bookId,
      readerId,
      durationSec,
      syncPoints: Array.isArray(syncPointsRaw) ? syncPointsRaw : [],
      audioPath: audioPath || undefined,
    });

    const book = await prisma.book.findFirst({ where: { id: parsed.bookId, ...notDeleted } });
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

    const reading = await prisma.reading.create({
      data: {
        bookId: parsed.bookId,
        readerId: parsed.readerId,
        audioPath: finalAudioPath,
        durationSec: parsed.durationSec,
        syncPoints: {
          create: parsed.syncPoints.map((sp) => ({
            pageIndex: sp.pageIndex,
            timeSec: sp.timeSec,
          })),
        },
      },
      include: {
        reader: true,
        syncPoints: { orderBy: { pageIndex: "asc" } },
        book: { include: { _count: { select: { pages: true } } } },
      },
    });

    return ok(serializeReadingDetail(reading), { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
