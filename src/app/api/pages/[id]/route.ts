import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { notDeleted, orderedTransaction, prisma } from "@/lib/db";
import { ApiError, ok, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import {
  deleteMedia,
  mediaUrl,
  saveOriginalPageImage,
  saveProcessedPageImage,
  type StoredPageImage,
} from "@/lib/media";
import { rebuildBookSpreads } from "@/lib/spreads";
import { assertBookRevision, expectedRevision, revisionHeaders } from "@/lib/revisions";
import { captureEditRecipeSchema } from "@/lib/validation";
import { requireTenantAccess } from "@/lib/tenant-api";
import {
  deleteAccountedTenantMedia,
  tenantMediaPathsByteSize,
} from "@/lib/media-quota";
import { reserveTenantStorage } from "@/lib/tenancy";

type Ctx = { params: Promise<{ id: string }> };

function serializeEditablePage(page: {
  id: string;
  bookId: string;
  imagePath: string | null;
  originalImagePath: string | null;
  editRecipe: Prisma.JsonValue | null;
  gutterRatio: number | null;
  book: {
    contentRevision: number;
    pageMode: "SINGLE_PAGE" | "DOUBLE_SPREAD";
  };
}) {
  return {
    id: page.id,
    bookId: page.bookId,
    originalUrl: mediaUrl(page.originalImagePath ?? page.imagePath),
    hasOriginal: Boolean(page.originalImagePath),
    imageUrl: mediaUrl(page.imagePath),
    editRecipe: page.editRecipe,
    gutterRatio: page.gutterRatio,
    contentRevision: page.book.contentRevision,
    pageMode: page.book.pageMode,
  };
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess();
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const page = await prisma.page.findFirst({
      where: { id, tenantId, kind: "IMAGE", book: { tenantId, ...notDeleted } },
      include: { book: true },
    });
    if (!page) return jsonError(NOT_FOUND, 404);
    return ok(serializeEditablePage(page), {
      headers: revisionHeaders(page.book.contentRevision),
    });
  } catch (error) {
    return handleError(error);
  }
}

// PATCH /api/pages/[id] — replace only this logical page's rendition/edit recipe.
// Pairing, stable ids, timing, and layoutRevision deliberately remain unchanged.
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  let processedImage: StoredPageImage | null = null;
  let originalPath: string | null = null;
  try {
    const { id } = await params;
    const initial = await prisma.page.findFirst({
      where: { id, tenantId, book: { tenantId, ...notDeleted } },
      select: { bookId: true, kind: true },
    });
    if (!initial || initial.kind !== "IMAGE") return jsonError(NOT_FOUND, 404);
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError("تصویر ویرایش‌شده ارسال نشد.", 400);
    const original = form.get("original");
    if (original !== null && !(original instanceof File)) {
      return jsonError("تصویر اصلی نامعتبر است.", 422);
    }
    const revisionValue = form.get("expectedRevision");
    const expected = expectedRevision(
      req,
      revisionValue === null ? undefined : Number(revisionValue),
    );
    const recipeValue = form.get("editRecipe");
    let editRecipe: Prisma.InputJsonValue | undefined;
    if (typeof recipeValue === "string" && recipeValue) {
      try {
        editRecipe = captureEditRecipeSchema.parse(JSON.parse(recipeValue)) as Prisma.InputJsonValue;
      } catch {
        throw new ApiError("تنظیمات ویرایش تصویر نامعتبر است.", 422);
      }
    }

    const stagedProcessed = await saveProcessedPageImage(tenantId, file);
    processedImage = stagedProcessed;
    if (original instanceof File) {
      originalPath = await saveOriginalPageImage(tenantId, original);
    }
    const stagedBytes = await tenantMediaPathsByteSize(tenantId, [
      stagedProcessed.imagePath,
      stagedProcessed.thumbnailPath,
      originalPath,
    ]);
    const committed = await orderedTransaction(
      `tenant:${tenantId}:book-pages:${initial.bookId}`,
      async (tx) => {
      const page = await tx.page.findFirst({
        where: {
          id,
          tenantId,
          kind: "IMAGE",
          book: { tenantId, ...notDeleted },
        },
        include: { book: true },
      });
      if (!page) return null;
      assertBookRevision(page.book.contentRevision, expected);
      await reserveTenantStorage(tx, tenantId, stagedBytes);
      const updatedPage = await tx.page.update({
        where: { id, tenantId },
        data: {
          imagePath: stagedProcessed.imagePath,
          ...(originalPath ? { originalImagePath: originalPath } : {}),
          ...(editRecipe !== undefined ? { editRecipe } : {}),
          // Renditions are centre-normalized by the capture processor. The original source
          // divider lives only in the validated recipe for future non-destructive re-editing.
          gutterRatio: page.book.pageMode === "DOUBLE_SPREAD" ? 0.5 : null,
          thumbnailPath: stagedProcessed.thumbnailPath,
          width: stagedProcessed.width,
          height: stagedProcessed.height,
          mimeType: stagedProcessed.mimeType,
          byteSize: stagedProcessed.byteSize,
          checksum: stagedProcessed.checksum,
          processingVersion: Math.max(page.processingVersion, 2),
        },
      });
      const book = await tx.book.update({
        where: { id: page.bookId, tenantId },
        data: { contentRevision: { increment: 1 } },
      });
      return {
        updatedPage,
        book,
        oldPaths: [
          page.imagePath,
          originalPath ? page.originalImagePath : null,
          page.thumbnailPath,
        ].filter((path): path is string => Boolean(path)),
      };
      },
    );
    if (!committed) {
      await Promise.all([
        deleteMedia(tenantId, processedImage.imagePath),
        deleteMedia(tenantId, processedImage.thumbnailPath),
        deleteMedia(tenantId, originalPath),
      ]);
      return jsonError(NOT_FOUND, 404);
    }
    // The database now owns these paths. A later response/serialization error must not remove
    // successfully committed media.
    processedImage = null;
    originalPath = null;
    await deleteAccountedTenantMedia(tenantId, committed.oldPaths);
    const page = await prisma.page.findFirstOrThrow({
      where: { id, tenantId },
      include: { book: true },
    });
    return ok(serializeEditablePage(page), {
      headers: revisionHeaders(committed.book.contentRevision),
    });
  } catch (error) {
    await Promise.all([
      deleteMedia(tenantId, processedImage?.imagePath),
      deleteMedia(tenantId, processedImage?.thumbnailPath),
      deleteMedia(tenantId, originalPath),
    ]);
    return handleError(error);
  }
}

// DELETE /api/pages/[id] — remove a page image and re-compact the remaining page indices.
export async function DELETE(req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const initial = await prisma.page.findFirst({
      where: { id, tenantId },
      select: { bookId: true },
    });
    if (!initial) return jsonError(NOT_FOUND, 404);
    const queryRevision = req.nextUrl.searchParams.get("expectedRevision");
    const expected = expectedRevision(req, queryRevision ? Number(queryRevision) : undefined);

    const removed = await orderedTransaction(`tenant:${tenantId}:book-pages:${initial.bookId}`, async (tx) => {
      const page = await tx.page.findFirst({ where: { id, tenantId } });
      if (!page) return null;
      if (page.blankRole === "PADDING") {
        throw new ApiError("صفحهٔ تکمیل‌کننده به‌صورت خودکار مدیریت می‌شود.", 422);
      }
      const book = await tx.book.findFirstOrThrow({
        where: { id: page.bookId, tenantId },
      });
      assertBookRevision(book.contentRevision, expected);
      await tx.page.delete({ where: { id, tenantId } });
      await rebuildBookSpreads(tx, tenantId, page.bookId);
      return {
        paths: [page.imagePath, page.originalImagePath, page.thumbnailPath].filter(
          (path): path is string => Boolean(path),
        ),
        bookId: page.bookId,
      };
    });
    if (!removed) return jsonError(NOT_FOUND, 404);

    await deleteAccountedTenantMedia(tenantId, removed.paths);
    const book = await prisma.book.findFirstOrThrow({
      where: { id: removed.bookId, tenantId },
    });
    return ok(
      { ok: true, layoutRevision: book.layoutRevision, contentRevision: book.contentRevision },
      { headers: revisionHeaders(book.contentRevision) },
    );
  } catch (err) {
    return handleError(err);
  }
}
