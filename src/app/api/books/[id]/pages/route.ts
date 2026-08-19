import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma, notDeleted, orderedTransaction } from "@/lib/db";
import { ok, handleError, jsonError, NOT_FOUND, ApiError } from "@/lib/api";
import {
  deleteMedia,
  MAX_PAGE_IMPORT_BYTES,
  saveOriginalPageImage,
  saveProcessedPageImage,
  type StoredPageImage,
} from "@/lib/media";
import {
  pageImportItemsSchema,
  pageReorderSchema,
  type PageImportMetadataInput,
} from "@/lib/validation";
import { serializeBookDetail } from "@/lib/serialize";
import { bookDetailInclude } from "@/lib/book-query";
import { rebuildBookSpreads } from "@/lib/spreads";
import { assertBookRevision, expectedRevision, revisionHeaders } from "@/lib/revisions";
import { requireTenantAccess } from "@/lib/tenant-api";
import { tenantMediaPathsByteSize } from "@/lib/media-quota";
import { reserveTenantStorage } from "@/lib/tenancy";

type Ctx = { params: Promise<{ id: string }> };

// POST /api/books/[id]/pages — append one or more page images (multipart, field "files").
export async function POST(req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const form = await req.formData();
    const files = form.getAll("files").filter((f): f is File => f instanceof File);
    const originals = form.getAll("originals").filter((f): f is File => f instanceof File);
    if (files.length === 0) return jsonError("تصویری ارسال نشد.", 400);
    if (files.length > 40) return jsonError("در هر نوبت حداکثر ۴۰ تصویر پذیرفته می‌شود.", 422);
    if (originals.length !== 0 && originals.length !== files.length) {
      return jsonError("تعداد تصویرهای اصلی و ویرایش‌شده یکسان نیست.", 422);
    }
    const uploadBytes = [...files, ...originals].reduce((sum, file) => sum + file.size, 0);
    if (uploadBytes > MAX_PAGE_IMPORT_BYTES) {
      return jsonError("حجم مجموع این نوبت بیش از ۸۰ مگابایت است.", 413);
    }
    const rawItems = form.get("items");
    let items: PageImportMetadataInput[];
    try {
      items = rawItems
        ? pageImportItemsSchema.parse(JSON.parse(String(rawItems)))
        : files.map(() => ({}));
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw new ApiError("اطلاعات ویرایش تصویر نامعتبر است.", 422);
      }
      throw error;
    }
    if (items.length !== files.length) {
      throw new ApiError("اطلاعات و تعداد تصویرهای ارسالی با هم هماهنگ نیستند.", 422);
    }
    const clientIds = items.flatMap((item) => (item.clientId ? [item.clientId] : []));
    if (new Set(clientIds).size !== clientIds.length) {
      throw new ApiError("شناسهٔ هر تصویر در یک نوبت باید یکتا باشد.", 422);
    }
    const formRevision = form.get("expectedRevision");
    const expected = expectedRevision(
      req,
      formRevision === null ? undefined : Number(formRevision),
    );

    const initiallyExisting = new Set(
      (
        await prisma.page.findMany({
          where: { tenantId, bookId: id, clientImportId: { in: clientIds } },
          select: { clientImportId: true },
        })
      ).flatMap((page) => (page.clientImportId ? [page.clientImportId] : [])),
    );
    if (
      items.length > 0 &&
      items.every((item) => item.clientId && initiallyExisting.has(item.clientId))
    ) {
      const existingBook = await prisma.book.findFirst({
        where: { id, tenantId, ...notDeleted },
        include: bookDetailInclude,
      });
      if (!existingBook) return jsonError(NOT_FOUND, 404);
      return ok(serializeBookDetail(existingBook), {
        headers: revisionHeaders(existingBook.contentRevision),
      });
    }

    const processedImages: Array<StoredPageImage | null> = files.map(() => null);
    const originalPaths: Array<string | null> = files.map(() => null);
    const stagedPaths = () =>
      [
        ...processedImages.flatMap((image) =>
          image ? [image.imagePath, image.thumbnailPath] : [],
        ),
        ...originalPaths,
      ].filter((path): path is string => Boolean(path));
    try {
      for (const [index, file] of files.entries()) {
        if (!items[index]?.clientId || !initiallyExisting.has(items[index]!.clientId!)) {
          processedImages[index] = await saveProcessedPageImage(tenantId, file);
          if (originals[index]) {
            originalPaths[index] = await saveOriginalPageImage(tenantId, originals[index]);
          }
        }
      }
      const stagedBytesByOffset = await Promise.all(
        files.map((_file, index) =>
          tenantMediaPathsByteSize(tenantId, [
            processedImages[index]?.imagePath,
            processedImages[index]?.thumbnailPath,
            originalPaths[index],
          ]),
        ),
      );
      const found = await orderedTransaction(`tenant:${tenantId}:book-pages:${id}`, async (tx) => {
        const book = await tx.book.findFirst({ where: { id, tenantId, ...notDeleted } });
        if (!book) return null;
        const nowExisting = new Set(
          (
            await tx.page.findMany({
              where: { tenantId, bookId: id, clientImportId: { in: clientIds } },
              select: { clientImportId: true },
            })
          ).flatMap((page) => (page.clientImportId ? [page.clientImportId] : [])),
        );
        const createOffsets = items
          .map((metadata, index) => ({ metadata, index }))
          .filter(({ metadata }) => !metadata.clientId || !nowExisting.has(metadata.clientId));
        if (createOffsets.length === 0) return { usedOffsets: [] as number[] };
        assertBookRevision(book.contentRevision, expected);
        await reserveTenantStorage(
          tx,
          tenantId,
          createOffsets.reduce((sum, { index }) => sum + stagedBytesByOffset[index], 0),
        );
        const max = await tx.page.aggregate({
          where: { tenantId, bookId: id },
          _max: { index: true },
        });
        const nextIndex = (max._max.index ?? -1) + 1;
        await tx.page.createMany({
          data: createOffsets.map(({ metadata, index: offset }, serial) => {
            const processed = processedImages[offset];
            if (!processed) throw new ApiError("فایل پردازش‌شدهٔ تصویر پیدا نشد.", 422);
            return {
              tenantId,
              bookId: id,
              imagePath: processed.imagePath,
              index: nextIndex + serial,
              clientImportId: metadata.clientId,
              kind: "IMAGE" as const,
              side: book.pageMode === "DOUBLE_SPREAD" ? ("FULL" as const) : ("RIGHT" as const),
              // The browser has already normalized the rendered split to its centre. Retain the
              // source divider in editRecipe, but never trust client rendition metadata here.
              gutterRatio: book.pageMode === "DOUBLE_SPREAD" ? 0.5 : null,
              originalImagePath: originalPaths[offset],
              thumbnailPath: processed.thumbnailPath,
              width: processed.width,
              height: processed.height,
              mimeType: processed.mimeType,
              byteSize: processed.byteSize,
              checksum: processed.checksum,
              processingVersion: 2,
              ...(metadata.editRecipe !== undefined
                ? { editRecipe: metadata.editRecipe as Prisma.InputJsonValue }
                : {}),
            };
          }),
        });
        await rebuildBookSpreads(tx, tenantId, id);
        return { usedOffsets: createOffsets.map(({ index }) => index) };
      });
      if (!found) {
        await Promise.all(stagedPaths().map((imagePath) => deleteMedia(tenantId, imagePath)));
        return jsonError(NOT_FOUND, 404);
      }
      const used = new Set(found.usedOffsets);
      await Promise.all(
        files.flatMap((_file, index) =>
          used.has(index)
            ? []
            : [
                processedImages[index]?.imagePath,
                processedImages[index]?.thumbnailPath,
                originalPaths[index],
              ]
                .filter((path): path is string => Boolean(path))
                .map((path) => deleteMedia(tenantId, path)),
        ),
      );
    } catch (error) {
      await Promise.all(stagedPaths().map((imagePath) => deleteMedia(tenantId, imagePath)));
      throw error;
    }

    const updated = await prisma.book.findFirst({
      where: { id, tenantId },
      include: bookDetailInclude,
    });
    return ok(serializeBookDetail(updated!), {
      headers: revisionHeaders(updated!.contentRevision),
    });
  } catch (err) {
    return handleError(err);
  }
}

// PATCH /api/books/[id]/pages — reorder pages (body: {order:[pageId,...]} in new RTL order).
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const { order, expectedRevision: bodyRevision } = pageReorderSchema.parse(body);
    const expected = expectedRevision(req, bodyRevision);

    const found = await orderedTransaction(`tenant:${tenantId}:book-pages:${id}`, async (tx) => {
      const book = await tx.book.findFirst({ where: { id, tenantId, ...notDeleted } });
      if (!book) return false;
      assertBookRevision(book.contentRevision, expected);
      const current = await tx.page.findMany({
        where: {
          tenantId,
          bookId: id,
          OR: [{ kind: "IMAGE" }, { blankRole: "ALIGNMENT" }],
        },
        orderBy: { index: "asc" },
        select: { id: true },
      });
      const unchanged =
        current.length === order.length && current.every((page, index) => page.id === order[index]);
      if (!unchanged) await rebuildBookSpreads(tx, tenantId, id, { order });
      return true;
    });
    if (!found) return jsonError(NOT_FOUND, 404);

    const updated = await prisma.book.findFirst({
      where: { id, tenantId },
      include: bookDetailInclude,
    });
    return ok(serializeBookDetail(updated!), {
      headers: revisionHeaders(updated!.contentRevision),
    });
  } catch (err) {
    return handleError(err);
  }
}
