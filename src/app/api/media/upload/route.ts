import { NextRequest } from "next/server";
import { requireAuth, ok, jsonError, handleError } from "@/lib/api";
import { saveMedia, saveMediaChunk, assembleMediaChunks } from "@/lib/media";

export async function POST(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;

  try {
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

      await saveMediaChunk(uploadId, chunkIndex, chunk);

      if (chunkIndex === totalChunks - 1) {
        // Final chunk: assemble all chunks
        const relPath = await assembleMediaChunks(uploadId, totalChunks, "audio", mimeType);
        return ok({ relPath }, { status: 201 });
      }

      return ok({ status: "chunk_saved", chunkIndex });
    }

    // Case 2: Direct single file upload
    if (chunk instanceof File) {
      const relPath = await saveMedia("audio", chunk);
      return ok({ relPath }, { status: 201 });
    }

    return jsonError("فایل ارسالی نامعتبر است.", 400);
  } catch (err) {
    return handleError(err);
  }
}
