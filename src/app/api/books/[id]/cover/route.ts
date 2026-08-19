import { NextRequest } from "next/server";
import { notDeleted, orderedTransaction } from "@/lib/db";
import { ok, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { saveMedia, deleteMedia } from "@/lib/media";
import { serializeBookDetail } from "@/lib/serialize";
import { bookDetailInclude } from "@/lib/book-query";
import {
  assertBookRevision,
  expectedRevision,
  revisionHeaders,
} from "@/lib/revisions";
import { requireTenantAccess } from "@/lib/tenant-api";
import {
  deleteAccountedTenantMedia,
  tenantMediaPathsByteSize,
} from "@/lib/media-quota";
import { reserveTenantStorage } from "@/lib/tenancy";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/books/[id]/cover — upload/replace the cover photo (multipart, field "file").
export async function POST(req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError("فایلی ارسال نشد.", 400);
    const rawRevision = form.get("expectedRevision");
    const expected = expectedRevision(
      req,
      rawRevision === null ? undefined : Number(rawRevision),
    );

    const relPath = await saveMedia(tenantId, "covers", file);
    const stagedBytes = await tenantMediaPathsByteSize(tenantId, [relPath]);
    let oldPath: string | null = null;
    let updated;
    try {
      updated = await orderedTransaction(`tenant:${tenantId}:book-pages:${id}`, async (tx) => {
        const book = await tx.book.findFirst({ where: { id, tenantId, ...notDeleted } });
        if (!book) return null;
        assertBookRevision(book.contentRevision, expected);
        await reserveTenantStorage(tx, tenantId, stagedBytes);
        oldPath = book.coverPath;
        return tx.book.update({
          where: { id, tenantId },
          data: { coverPath: relPath, contentRevision: { increment: 1 } },
          include: bookDetailInclude,
        });
      });
    } catch (error) {
      await deleteMedia(tenantId, relPath);
      throw error;
    }
    if (!updated) {
      await deleteMedia(tenantId, relPath);
      return jsonError(NOT_FOUND, 404);
    }
    await deleteAccountedTenantMedia(tenantId, [oldPath]);
    return ok(serializeBookDetail(updated), {
      headers: revisionHeaders(updated.contentRevision),
    });
  } catch (err) {
    return handleError(err);
  }
}
