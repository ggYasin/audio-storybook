import { NextRequest } from "next/server";
import { prisma, notDeleted } from "@/lib/db";
import { ok, requireAuth, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { saveMedia, deleteMedia } from "@/lib/media";
import { serializeBookDetail } from "@/lib/serialize";

type Ctx = { params: Promise<{ id: string }> };

const bookDetailInclude = {
  group: true,
  pages: { orderBy: { index: "asc" as const } },
  readings: { where: notDeleted, orderBy: { createdAt: "asc" as const }, include: { reader: true } },
};

// POST /api/books/[id]/cover — upload/replace the cover photo (multipart, field "file").
export async function POST(req: NextRequest, { params }: Ctx) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const { id } = await params;
    const book = await prisma.book.findFirst({ where: { id, ...notDeleted } });
    if (!book) return jsonError(NOT_FOUND, 404);

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError("فایلی ارسال نشد.", 400);

    const relPath = await saveMedia("covers", file);
    await deleteMedia(book.coverPath);
    const updated = await prisma.book.update({
      where: { id },
      data: { coverPath: relPath },
      include: bookDetailInclude,
    });
    return ok(serializeBookDetail(updated));
  } catch (err) {
    return handleError(err);
  }
}
