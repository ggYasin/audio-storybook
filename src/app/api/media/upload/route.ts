import { NextRequest } from "next/server";
import { ok, jsonError, handleError } from "@/lib/api";
import {
  assembleMediaChunks,
  cancelMediaChunkUpload,
  cleanupExpiredMediaChunkUploads,
  deleteMedia,
  saveMedia,
  saveMediaChunk,
} from "@/lib/media";
import { requireTenantAccess } from "@/lib/tenant-api";
import { serializableTransaction } from "@/lib/db";
import { tenantMediaPathsByteSize } from "@/lib/media-quota";
import { releaseTenantStorage, reserveTenantStorage } from "@/lib/tenancy";

function reserveBytes(tenantId: string, bytes: number): Promise<unknown> {
  return serializableTransaction((tx) => reserveTenantStorage(tx, tenantId, bytes));
}

function releaseBytes(tenantId: string, bytes: number): Promise<unknown> {
  return serializableTransaction((tx) => releaseTenantStorage(tx, tenantId, bytes));
}

async function reserveUploadedMedia(tenantId: string, relPath: string): Promise<void> {
  try {
    const bytes = await tenantMediaPathsByteSize(tenantId, [relPath]);
    await serializableTransaction((tx) => reserveTenantStorage(tx, tenantId, bytes));
  } catch (error) {
    await deleteMedia(tenantId, relPath);
    throw error;
  }
}

export async function POST(req: NextRequest) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;

  try {
    await cleanupExpiredMediaChunkUploads(tenantId, (bytes) =>
      releaseBytes(tenantId, bytes).then(() => undefined),
    );
    const form = await req.formData();

    const uploadId = form.get("uploadId") as string | null;
    const chunkIndexStr = form.get("chunkIndex") as string | null;
    const totalChunksStr = form.get("totalChunks") as string | null;
    const chunk = form.get("chunk") || form.get("file") || form.get("audio");

    // Case 1: Chunked upload
    if (uploadId && chunkIndexStr !== null && totalChunksStr !== null && chunk instanceof Blob) {
      const chunkIndex = parseInt(chunkIndexStr, 10);
      const totalChunks = parseInt(totalChunksStr, 10);
      const mimeType = (form.get("mimeType") as string) || "audio/wav";

      if (
        !Number.isSafeInteger(chunkIndex) ||
        !Number.isSafeInteger(totalChunks) ||
        chunkIndex < 0 ||
        totalChunks < 1 ||
        chunkIndex >= totalChunks
      ) {
        return jsonError("اطلاعات بخش آپلود نامعتبر است.", 422);
      }

      await saveMediaChunk(
        tenantId,
        uploadId,
        chunkIndex,
        totalChunks,
        mimeType,
        chunk,
        (bytes) => reserveBytes(tenantId, bytes).then(() => undefined),
        (bytes) => releaseBytes(tenantId, bytes).then(() => undefined),
      );

      if (chunkIndex === totalChunks - 1) {
        // Final chunk: assemble all chunks
        const relPath = await assembleMediaChunks(
          tenantId,
          uploadId,
          totalChunks,
          "audio",
          mimeType,
        );
        return ok({ relPath }, { status: 201 });
      }

      return ok({ status: "chunk_saved", chunkIndex });
    }

    // Case 2: Direct single file upload
    if (chunk instanceof File) {
      const relPath = await saveMedia(tenantId, "audio", chunk);
      await reserveUploadedMedia(tenantId, relPath);
      return ok({ relPath }, { status: 201 });
    }

    return jsonError("فایل ارسالی نامعتبر است.", 400);
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(req: NextRequest) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const uploadId = req.nextUrl.searchParams.get("uploadId")?.trim();
    if (!uploadId) return jsonError("شناسه آپلود نامعتبر است.", 422);
    const releasedBytes = await cancelMediaChunkUpload(tenantId, uploadId, (bytes) =>
      releaseBytes(tenantId, bytes).then(() => undefined),
    );
    return ok({ ok: true, releasedBytes });
  } catch (error) {
    return handleError(error);
  }
}
