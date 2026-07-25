import { apiForm } from "./client";

export interface ChunkUploadProgress {
  uploadedBytes: number;
  totalBytes: number;
  percent: number;
}

/**
 * Upload an audio file/blob in 4MB chunks to prevent body size limit failures
 * and proxy timeouts. Returns the final relative media path (e.g. "audio/abc.wav").
 */
export async function uploadAudioInChunks(
  blob: Blob | File,
  onProgress?: (progress: ChunkUploadProgress) => void
): Promise<string> {
  const CHUNK_SIZE = 4 * 1024 * 1024; // 4 MB per chunk
  const totalBytes = blob.size;

  // Single upload for files <= 4MB
  if (totalBytes <= CHUNK_SIZE) {
    const fd = new FormData();
    fd.append("file", blob, "reading.wav");
    onProgress?.({ uploadedBytes: totalBytes, totalBytes, percent: 50 });
    const res = await apiForm<{ relPath: string }>("/api/media/upload", fd);
    onProgress?.({ uploadedBytes: totalBytes, totalBytes, percent: 100 });
    return res.relPath;
  }

  // Chunked upload for files > 4MB
  const totalChunks = Math.ceil(totalBytes / CHUNK_SIZE);
  const uploadId = `${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 9)}`;

  let finalRelPath = "";

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(start + CHUNK_SIZE, totalBytes);
    const chunkBlob = blob.slice(start, end, blob.type || "audio/wav");

    const fd = new FormData();
    fd.append("uploadId", uploadId);
    fd.append("chunkIndex", String(i));
    fd.append("totalChunks", String(totalChunks));
    fd.append("mimeType", blob.type || "audio/wav");
    fd.append("chunk", chunkBlob, `chunk_${i}`);

    const res = await apiForm<{ relPath?: string; status?: string }>("/api/media/upload", fd);

    const uploadedBytes = end;
    const percent = Math.round((uploadedBytes / totalBytes) * 100);
    onProgress?.({ uploadedBytes, totalBytes, percent });

    if (res.relPath) {
      finalRelPath = res.relPath;
    }
  }

  if (!finalRelPath) {
    throw new Error("آپلود فایل صوتی کامل نشد.");
  }

  return finalRelPath;
}
