import { NextRequest } from "next/server";
import { prisma, notDeleted } from "@/lib/db";
import { ok, requireAuth, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { readingCreateSchema } from "@/lib/validation";
import { saveMedia } from "@/lib/media";
import { serializeReadingDetail } from "@/lib/reading-serialize";

// POST /api/readings — create a reading (multipart):
//   fields: bookId, readerId, durationSec, syncPoints (JSON string), audio (File)
export async function POST(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const form = await req.formData();
    const audio = form.get("audio");
    if (!(audio instanceof File)) return jsonError("فایل صوتی ارسال نشد.", 400);

    const syncRaw = form.get("syncPoints");
    const parsed = readingCreateSchema.parse({
      bookId: form.get("bookId"),
      readerId: form.get("readerId"),
      durationSec: form.get("durationSec"),
      syncPoints: typeof syncRaw === "string" && syncRaw ? JSON.parse(syncRaw) : [],
    });

    const book = await prisma.book.findFirst({ where: { id: parsed.bookId, ...notDeleted } });
    if (!book) return jsonError(NOT_FOUND, 404);
    const reader = await prisma.readerProfile.findFirst({
      where: { id: parsed.readerId, ...notDeleted },
    });
    if (!reader) return jsonError("راوی پیدا نشد.", 404);

    const audioPath = await saveMedia("audio", audio);

    const reading = await prisma.reading.create({
      data: {
        bookId: parsed.bookId,
        readerId: parsed.readerId,
        audioPath,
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
