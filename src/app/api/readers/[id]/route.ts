import { NextRequest } from "next/server";
import { prisma, notDeleted, serializableTransaction } from "@/lib/db";
import { ok, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { readerUpdateSchema } from "@/lib/validation";
import { saveMedia, deleteMedia } from "@/lib/media";
import { serializeReader } from "@/lib/serialize";
import { t } from "@/lib/strings";
import { requireTenantAccess } from "@/lib/tenant-api";
import {
  deleteAccountedTenantMedia,
  tenantMediaPathsByteSize,
} from "@/lib/media-quota";
import { reserveTenantStorage } from "@/lib/tenancy";

type Ctx = { params: Promise<{ id: string }> };

// PATCH /api/readers/[id] — update name and/or photo (multipart: name?, file?).
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  let stagedPhotoPath: string | null = null;
  try {
    const { id } = await params;
    const form = await req.formData();
    const nameRaw = form.get("name");
    const { name } = readerUpdateSchema.parse({
      name: typeof nameRaw === "string" && nameRaw.length ? nameRaw : undefined,
    });

    const file = form.get("file");
    if (file instanceof File) {
      stagedPhotoPath = await saveMedia(tenantId, "avatars", file);
    }
    const stagedBytes = await tenantMediaPathsByteSize(tenantId, [stagedPhotoPath]);

    const result = await serializableTransaction(async (tx) => {
      const reader = await tx.readerProfile.findFirst({
        where: { id, tenantId, ...notDeleted },
      });
      if (!reader) return null;
      await reserveTenantStorage(tx, tenantId, stagedBytes);
      const updated = await tx.readerProfile.update({
        where: { id, tenantId },
        data: {
          ...(name ? { name } : {}),
          ...(stagedPhotoPath ? { photoPath: stagedPhotoPath } : {}),
        },
        include: {
          _count: {
            select: { readings: { where: { tenantId, ...notDeleted } } },
          },
        },
      });
      return { updated, oldPhotoPath: stagedPhotoPath ? reader.photoPath : null };
    });
    if (!result) {
      await deleteMedia(tenantId, stagedPhotoPath);
      stagedPhotoPath = null;
      return jsonError(NOT_FOUND, 404);
    }
    stagedPhotoPath = null;
    await deleteAccountedTenantMedia(tenantId, [result.oldPhotoPath]);
    return ok(serializeReader(result.updated, result.updated._count.readings));
  } catch (err) {
    await deleteMedia(tenantId, stagedPhotoPath);
    return handleError(err);
  }
}

// DELETE /api/readers/[id] — blocked if the reader still has (non-deleted) readings.
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const reader = await prisma.readerProfile.findFirst({
      where: { id, tenantId, ...notDeleted },
    });
    if (!reader) return jsonError(NOT_FOUND, 404);

    const readingCount = await prisma.reading.count({
      where: { tenantId, readerId: id, ...notDeleted },
    });
    if (readingCount > 0) return jsonError(t.readerHasReadings, 409);

    await prisma.readerProfile.update({
      where: { id, tenantId },
      data: { deletedAt: new Date() },
    });
    return ok({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
