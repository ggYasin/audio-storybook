import { promises as fs } from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import sharp from "sharp";

/**
 * Filesystem media storage. All uploaded media (covers, pages, audio, avatars) lives under
 * MEDIA_ROOT and is served ONLY through the authenticated /api/media route — never public.
 * We store a relative path ("covers/ab12.jpg") on records and resolve it against the root here.
 */

export type MediaKind = "covers" | "pages" | "page-originals" | "page-thumbnails" | "audio" | "avatars";

const persistentDir =
  process.env.PERSISTENT_STORAGE_PATH ||
  process.env.PERSISTENT_STORAGE ||
  process.env.PERSISTENT_STORAGE_DIR ||
  (process.env.NODE_ENV === "production" ? "/storage" : "");
const defaultMediaRoot = persistentDir
  ? path.join(persistentDir, "media")
  : path.join(process.cwd(), "data/media");

const MEDIA_ROOT = path.resolve(process.env.MEDIA_ROOT || defaultMediaRoot);

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/wav": "wav",
  "audio/wave": "wav",
  "audio/x-wav": "wav",
};

const CONTENT_TYPE_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  webm: "audio/webm",
  ogg: "audio/ogg",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
};

function extFor(mime: string, fallbackName?: string): string {
  if (EXT_BY_MIME[mime]) return EXT_BY_MIME[mime];
  const fromName = fallbackName?.split(".").pop()?.toLowerCase();
  if (fromName && Object.values(EXT_BY_MIME).includes(fromName)) return fromName;
  return "bin";
}

export function contentTypeForPath(relPath: string): string {
  const ext = relPath.split(".").pop()?.toLowerCase() || "";
  return CONTENT_TYPE_BY_EXT[ext] || "application/octet-stream";
}

async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true });
}

// Upload caps to prevent memory/disk exhaustion.
const MAX_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB per image
const MAX_AUDIO_BYTES = 80 * 1024 * 1024; // 80 MB per recording/import
export const MAX_PAGE_IMAGE_BYTES = 24 * 1024 * 1024;
export const MAX_PAGE_IMPORT_BYTES = 80 * 1024 * 1024;
const MAX_PAGE_INPUT_PIXELS = 40_000_000;

/** Thrown for a rejected upload; carries a Persian message surfaced to the user. */
export class MediaError extends Error {}

export type StoredPageImage = {
  imagePath: string;
  thumbnailPath: string | null;
  width: number;
  height: number;
  mimeType: "image/jpeg";
  byteSize: number;
  checksum: string;
};

async function writeMediaBuffer(kind: MediaKind, buffer: Buffer, extension: string) {
  const filename = `${Date.now().toString(36)}-${randomBytes(6).toString("hex")}.${extension}`;
  const relPath = path.posix.join(kind, filename);
  await ensureDir(path.join(MEDIA_ROOT, kind));
  await fs.writeFile(path.join(MEDIA_ROOT, relPath), buffer, { flag: "wx" });
  return relPath;
}

async function decodePageImage(file: File) {
  if (file.size <= 0 || file.size > MAX_PAGE_IMAGE_BYTES) {
    throw new MediaError("حجم هر تصویر باید کمتر از ۲۴ مگابایت باشد.");
  }

  const input = Buffer.from(await file.arrayBuffer());
  try {
    const probe = sharp(input, {
      animated: false,
      failOn: "error",
      limitInputPixels: MAX_PAGE_INPUT_PIXELS,
      sequentialRead: true,
    });
    const metadata = await probe.metadata();
    const width = metadata.width ?? 0;
    const height = metadata.height ?? 0;
    if (!width || !height || width * height > MAX_PAGE_INPUT_PIXELS) {
      throw new MediaError("ابعاد تصویر بیش از حد بزرگ یا نامعتبر است.");
    }
    if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format)) {
      throw new MediaError("فقط تصویر JPEG، PNG یا WebP پذیرفته می‌شود.");
    }
    if ((metadata.pages ?? 1) !== 1) {
      throw new MediaError("تصویر متحرک یا چندصفحه‌ای پذیرفته نمی‌شود.");
    }
    return input;
  } catch (error) {
    if (error instanceof MediaError) throw error;
    throw new MediaError("فایل انتخاب‌شده تصویر سالم و قابل خواندن نیست.");
  }
}

/**
 * Decode and canonicalize an edited page. Claimed MIME and dimensions are never trusted: Sharp
 * validates the actual bytes, strips metadata, bounds pixels, and emits a predictable JPEG plus
 * a small private thumbnail for the parent composer.
 */
export async function saveProcessedPageImage(file: File): Promise<StoredPageImage> {
  const input = await decodePageImage(file);
  try {
    const pipeline = sharp(input, {
      animated: false,
      failOn: "error",
      limitInputPixels: MAX_PAGE_INPUT_PIXELS,
      sequentialRead: true,
    })
      .rotate()
      .flatten({ background: "#ffffff" })
      .resize({
        width: 2560,
        height: 2560,
        fit: "inside",
        withoutEnlargement: true,
      });
    const imageBuffer = await pipeline
      .clone()
      .jpeg({ quality: 92, chromaSubsampling: "4:4:4", mozjpeg: true })
      .toBuffer();
    const thumbnailBuffer = await pipeline
      .clone()
      .resize({ width: 480, height: 320, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 78, chromaSubsampling: "4:2:0", mozjpeg: true })
      .toBuffer();
    const metadata = await sharp(imageBuffer).metadata();
    if (!metadata.width || !metadata.height) {
      throw new MediaError("ساخت تصویر صفحه کامل نشد.");
    }

    let imagePath: string | null = null;
    let thumbnailPath: string | null = null;
    try {
      imagePath = await writeMediaBuffer("pages", imageBuffer, "jpg");
      thumbnailPath = await writeMediaBuffer("page-thumbnails", thumbnailBuffer, "jpg");
    } catch (error) {
      await Promise.all([deleteMedia(imagePath), deleteMedia(thumbnailPath)]);
      throw error;
    }
    return {
      imagePath,
      thumbnailPath,
      width: metadata.width,
      height: metadata.height,
      mimeType: "image/jpeg",
      byteSize: imageBuffer.byteLength,
      checksum: createHash("sha256").update(imageBuffer).digest("hex"),
    };
  } catch (error) {
    if (error instanceof MediaError) throw error;
    throw new MediaError("پردازش امن تصویر صفحه انجام نشد.");
  }
}

/** Store a bounded, metadata-free editable source for future non-destructive re-editing. */
export async function saveOriginalPageImage(file: File): Promise<string> {
  const input = await decodePageImage(file);
  try {
    const output = await sharp(input, {
      animated: false,
      failOn: "error",
      limitInputPixels: MAX_PAGE_INPUT_PIXELS,
      sequentialRead: true,
    })
      .rotate()
      .flatten({ background: "#ffffff" })
      .resize({ width: 4096, height: 4096, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 94, chromaSubsampling: "4:4:4", mozjpeg: true })
      .toBuffer();
    return await writeMediaBuffer("page-originals", output, "jpg");
  } catch (error) {
    if (error instanceof MediaError) throw error;
    throw new MediaError("ذخیرهٔ نسخهٔ اصلی تصویر انجام نشد.");
  }
}

/** Persist an uploaded file and return its relative path (e.g. "covers/ab12cd.jpg"). */
export async function saveMedia(kind: MediaKind, file: File): Promise<string> {
  // Reject unknown/unsupported types up front — extension is derived from an allowlist, so an
  // unknown MIME could otherwise land as ".bin". Also enforce a per-kind size cap.
  if (!EXT_BY_MIME[file.type]) {
    throw new MediaError("نوع فایل پشتیبانی نمی‌شود.");
  }
  const limit = kind === "audio" ? MAX_AUDIO_BYTES : MAX_IMAGE_BYTES;
  if (file.size > limit) {
    throw new MediaError("حجم فایل بیش از حد مجاز است.");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const ext = extFor(file.type, file.name);
  return writeMediaBuffer(kind, buffer, ext);
}

/** Resolve a stored relative path to an absolute path, guarding against traversal. */
export function resolveMediaPath(relPath: string): string | null {
  if (!relPath || relPath.includes("\0") || path.isAbsolute(relPath)) return null;
  const normalized = relPath.replace(/\\/g, "/");
  if (path.isAbsolute(normalized)) return null;
  const abs = path.resolve(MEDIA_ROOT, normalized);
  const rootPrefix = MEDIA_ROOT.endsWith(path.sep) ? MEDIA_ROOT : MEDIA_ROOT + path.sep;
  if (!abs.startsWith(rootPrefix)) return null;
  return abs;
}

/** Read a stored media file; returns null if missing. */
export async function readMedia(relPath: string): Promise<Buffer | null> {
  const abs = resolveMediaPath(relPath);
  if (!abs) return null;
  try {
    return await fs.readFile(abs);
  } catch {
    return null;
  }
}

/** Best-effort delete (media cleanup is non-critical; soft-deleted records keep their files). */
export async function deleteMedia(relPath: string | null | undefined): Promise<void> {
  if (!relPath) return;
  const abs = resolveMediaPath(relPath);
  if (!abs) return;
  try {
    await fs.unlink(abs);
  } catch {
    /* ignore */
  }
}

export function mediaUrl(relPath: string | null | undefined): string | null {
  if (!relPath) return null;
  return `/api/media/${relPath}`;
}

/** Save a single chunk of an upload into temp storage. */
export async function saveMediaChunk(
  uploadId: string,
  chunkIndex: number,
  chunkFile: Blob | File
): Promise<void> {
  if (!uploadId || !/^[a-zA-Z0-9_-]+$/.test(uploadId)) {
    throw new MediaError("شناسه آپلود نامعتبر است.");
  }
  const tempDir = path.join(MEDIA_ROOT, "temp", uploadId);
  await ensureDir(tempDir);
  const buffer = Buffer.from(await chunkFile.arrayBuffer());
  const chunkPath = path.join(tempDir, `chunk_${chunkIndex}`);
  await fs.writeFile(chunkPath, buffer);
}

/** Assemble all uploaded chunks into a single media file under `kind` (e.g. "audio"). */
export async function assembleMediaChunks(
  uploadId: string,
  totalChunks: number,
  kind: MediaKind,
  mimeType: string,
  filenameHint?: string
): Promise<string> {
  if (!uploadId || !/^[a-zA-Z0-9_-]+$/.test(uploadId)) {
    throw new MediaError("شناسه آپلود نامعتبر است.");
  }
  const tempDir = path.join(MEDIA_ROOT, "temp", uploadId);
  const ext = extFor(mimeType, filenameHint || "reading.wav");
  const filename = `${Date.now().toString(36)}-${randomBytes(6).toString("hex")}.${ext}`;
  const relPath = path.posix.join(kind, filename);
  const absTarget = path.join(MEDIA_ROOT, relPath);
  const absDir = path.join(MEDIA_ROOT, kind);
  await ensureDir(absDir);

  const writeStream = (await fs.open(absTarget, "w")).createWriteStream();
  for (let i = 0; i < totalChunks; i++) {
    const chunkPath = path.join(tempDir, `chunk_${i}`);
    const chunkBuf = await fs.readFile(chunkPath);
    writeStream.write(chunkBuf);
  }
  await new Promise<void>((resolve, reject) => {
    writeStream.end((err?: Error | null) => (err ? reject(err) : resolve()));
  });

  // Cleanup temp directory
  await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  return relPath;
}
