import { NextRequest } from "next/server";
import { prisma, notDeleted } from "@/lib/db";
import { ok, requireAuth, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { readerUpdateSchema } from "@/lib/validation";
import { saveMedia, deleteMedia } from "@/lib/media";
import { serializeReader } from "@/lib/serialize";
import { t } from "@/lib/strings";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/readers/[id] — update name and/or photo (multipart: name?, file?).
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const { id } = await params;
    const reader = await prisma.readerProfile.findFirst({ where: { id, ...notDeleted } });
    if (!reader) return jsonError(NOT_FOUND, 404);

    const form = await req.formData();
    const nameRaw = form.get("name");
    const { name } = readerUpdateSchema.parse({
      name: typeof nameRaw === "string" && nameRaw.length ? nameRaw : undefined,
    });

    const file = form.get("file");
    let photoPath = reader.photoPath;
    if (file instanceof File) {
      photoPath = await saveMedia("avatars", file);
      await deleteMedia(reader.photoPath);
    }

    const updated = await prisma.readerProfile.update({
      where: { id },
      data: { ...(name ? { name } : {}), photoPath },
      include: { _count: { select: { readings: { where: notDeleted } } } },
    });
    return ok(serializeReader(updated, updated._count.readings));
  } catch (err) {
    return handleError(err);
  }
}

// DELETE /api/readers/[id] — blocked if the reader still has (non-deleted) readings.
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const { id } = await params;
    const reader = await prisma.readerProfile.findFirst({ where: { id, ...notDeleted } });
    if (!reader) return jsonError(NOT_FOUND, 404);

    const readingCount = await prisma.reading.count({ where: { readerId: id, ...notDeleted } });
    if (readingCount > 0) return jsonError(t.readerHasReadings, 409);

    await prisma.readerProfile.update({ where: { id }, data: { deletedAt: new Date() } });
    return ok({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
