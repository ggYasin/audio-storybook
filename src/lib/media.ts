import { promises as fs } from "node:fs";
import type { Dirent } from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import sharp from "sharp";

/**
 * Filesystem media storage. All uploaded media (covers, pages, audio, avatars) lives under
 * MEDIA_ROOT and is served ONLY through the authenticated /api/media route — never public.
 * We store a relative path ("covers/ab12.jpg") on records and resolve it against the root here.
 */

export type MediaKind = "covers" | "pages" | "page-originals" | "page-thumbnails" | "audio" | "avatars";

/**
 * The first multi-tenant migration assigns every pre-existing family to this deterministic
 * tenant. Only that tenant may keep resolving the old, unprefixed media paths while its files are
 * progressively replaced. Every new write is tenant-prefixed, including writes for this tenant.
 */
export const LEGACY_TENANT_ID = "tenant_legacy";
const TENANT_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const MEDIA_KINDS = new Set<MediaKind>([
  "covers",
  "pages",
  "page-originals",
  "page-thumbnails",
  "audio",
  "avatars",
]);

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
export const MAX_AUDIO_BYTES = 80 * 1024 * 1024; // 80 MB per recording/import
export const MAX_AUDIO_CHUNK_BYTES = 5 * 1024 * 1024;
export const MAX_AUDIO_CHUNKS = Math.ceil(MAX_AUDIO_BYTES / MAX_AUDIO_CHUNK_BYTES);
export const MAX_PAGE_IMAGE_BYTES = 24 * 1024 * 1024;
export const MAX_PAGE_IMPORT_BYTES = 80 * 1024 * 1024;
const MAX_PAGE_INPUT_PIXELS = 40_000_000;
const CHUNK_UPLOAD_EXPIRY_MS = 24 * 60 * 60 * 1000;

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

const AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/ogg",
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/x-m4a",
  "audio/wav",
  "audio/wave",
  "audio/x-wav",
]);

function assertAudioBytes(buffer: Buffer, mimeType: string): void {
  const ascii = (start: number, end: number) => buffer.subarray(start, end).toString("ascii");
  const isWav = buffer.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE";
  const isOgg = buffer.length >= 4 && ascii(0, 4) === "OggS";
  const isWebm =
    buffer.length >= 4 &&
    buffer[0] === 0x1a &&
    buffer[1] === 0x45 &&
    buffer[2] === 0xdf &&
    buffer[3] === 0xa3;
  const isMp4 = buffer.length >= 12 && ascii(4, 8) === "ftyp";
  const isMp3 =
    (buffer.length >= 3 && ascii(0, 3) === "ID3") ||
    (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0);
  const valid =
    ((mimeType === "audio/wav" || mimeType === "audio/wave" || mimeType === "audio/x-wav") &&
      isWav) ||
    (mimeType === "audio/ogg" && isOgg) ||
    (mimeType === "audio/webm" && isWebm) ||
    ((mimeType === "audio/mp4" || mimeType === "audio/x-m4a") && isMp4) ||
    ((mimeType === "audio/mpeg" || mimeType === "audio/mp3") && isMp3);
  if (!valid) throw new MediaError("محتوای فایل صوتی با نوع اعلام‌شده هماهنگ نیست.");
}

function assertTenantId(tenantId: string): void {
  if (!TENANT_ID_PATTERN.test(tenantId)) {
    throw new MediaError("شناسهٔ فضای خانوادگی نامعتبر است.");
  }
}

export function tenantMediaPrefix(tenantId: string): string {
  assertTenantId(tenantId);
  return path.posix.join("tenants", tenantId);
}

async function writeMediaBuffer(
  tenantId: string,
  kind: MediaKind,
  buffer: Buffer,
  extension: string,
) {
  const tenantPrefix = tenantMediaPrefix(tenantId);
  const filename = `${Date.now().toString(36)}-${randomBytes(6).toString("hex")}.${extension}`;
  const relPath = path.posix.join(tenantPrefix, kind, filename);
  await ensureDir(path.join(MEDIA_ROOT, tenantPrefix, kind));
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
export async function saveProcessedPageImage(
  tenantId: string,
  file: File,
): Promise<StoredPageImage> {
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
      imagePath = await writeMediaBuffer(tenantId, "pages", imageBuffer, "jpg");
      thumbnailPath = await writeMediaBuffer(
        tenantId,
        "page-thumbnails",
        thumbnailBuffer,
        "jpg",
      );
    } catch (error) {
      await Promise.all([
        deleteMedia(tenantId, imagePath),
        deleteMedia(tenantId, thumbnailPath),
      ]);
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
export async function saveOriginalPageImage(tenantId: string, file: File): Promise<string> {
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
    return await writeMediaBuffer(tenantId, "page-originals", output, "jpg");
  } catch (error) {
    if (error instanceof MediaError) throw error;
    throw new MediaError("ذخیرهٔ نسخهٔ اصلی تصویر انجام نشد.");
  }
}

/** Persist an uploaded file and return its relative path (e.g. "covers/ab12cd.jpg"). */
export async function saveMedia(
  tenantId: string,
  kind: MediaKind,
  file: File,
): Promise<string> {
  assertTenantId(tenantId);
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
  if (kind === "audio") assertAudioBytes(buffer, file.type);
  const ext = extFor(file.type, file.name);
  return writeMediaBuffer(tenantId, kind, buffer, ext);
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

/**
 * Resolve a path only when it belongs to the active tenant. This is the authorization boundary
 * used by media streaming and cleanup; knowing another tenant's opaque filename never grants
 * access. Legacy, unprefixed paths are available exclusively to the migrated legacy tenant.
 */
export function resolveTenantMediaPath(tenantId: string, relPath: string): string | null {
  if (!TENANT_ID_PATTERN.test(tenantId) || !relPath) return null;
  const normalized = relPath.replace(/\\/g, "/");
  const expectedPrefix = `${path.posix.join("tenants", tenantId)}/`;
  if (!normalized.startsWith(expectedPrefix)) return null;
  return resolveMediaPath(normalized);
}

export function isTenantMediaPath(
  tenantId: string,
  relPath: string,
  kind?: MediaKind,
): boolean {
  if (!resolveTenantMediaPath(tenantId, relPath)) return false;
  if (!kind) return true;
  return relPath.replace(/\\/g, "/").startsWith(`${tenantMediaPrefix(tenantId)}/${kind}/`);
}

/**
 * Resolve an unprefixed path after its database ownership has been proven by the caller. This is
 * intentionally separate from resolveTenantMediaPath so a route cannot accidentally turn the
 * legacy compatibility exception into a blanket authorization rule.
 */
export function resolveOwnedLegacyMediaPath(tenantId: string, relPath: string): string | null {
  if (tenantId !== LEGACY_TENANT_ID || !relPath) return null;
  const normalized = relPath.replace(/\\/g, "/");
  const [firstSegment] = normalized.split("/");
  if (!MEDIA_KINDS.has(firstSegment as MediaKind) || normalized.startsWith("tenants/")) return null;
  return resolveMediaPath(normalized);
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

/** Return the on-disk size of a tenant-owned media object, or zero when it is unavailable. */
export async function tenantMediaByteSize(
  tenantId: string,
  relPath: string | null | undefined,
): Promise<number> {
  if (!relPath) return 0;
  const abs =
    resolveTenantMediaPath(tenantId, relPath) ?? resolveOwnedLegacyMediaPath(tenantId, relPath);
  if (!abs) return 0;
  try {
    const stat = await fs.stat(abs);
    return stat.isFile() ? stat.size : 0;
  } catch {
    return 0;
  }
}

/** Best-effort delete (media cleanup is non-critical; soft-deleted records keep their files). */
export async function deleteMedia(
  tenantId: string,
  relPath: string | null | undefined,
): Promise<number> {
  if (!relPath) return 0;
  // Callers delete a path read from a tenant-scoped database record. The legacy fallback keeps
  // pre-migration replacements and removals working for the deterministic bootstrap tenant.
  const abs =
    resolveTenantMediaPath(tenantId, relPath) ?? resolveOwnedLegacyMediaPath(tenantId, relPath);
  if (!abs) return 0;
  try {
    const stat = await fs.stat(abs);
    await fs.unlink(abs);
    return stat.isFile() ? stat.size : 0;
  } catch {
    return 0;
  }
}

export function mediaUrl(relPath: string | null | undefined): string | null {
  if (!relPath) return null;
  return `/api/media/${relPath}`;
}

type ChunkManifest = {
  version: 1;
  totalChunks: number;
  mimeType: string;
  createdAt: number;
  updatedAt: number;
  received: Record<string, { size: number; checksum: string }>;
};

type StorageDeltaCallback = (bytes: number) => Promise<void>;

type StagedMediaManifest = {
  version: 1;
  relPath: string;
  byteSize: number;
  createdAt: number;
};

export type StagedMediaClaim = {
  relPath: string;
  byteSize: number;
  commit(): Promise<void>;
  rollback(): Promise<void>;
};

const globalForChunkLocks = globalThis as unknown as {
  qesehChunkUploadLocks?: Map<string, Promise<void>>;
};
const chunkUploadLocks =
  globalForChunkLocks.qesehChunkUploadLocks ?? new Map<string, Promise<void>>();
globalForChunkLocks.qesehChunkUploadLocks = chunkUploadLocks;

async function withChunkUploadLock<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const previous = chunkUploadLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.catch(() => undefined).then(() => current);
  chunkUploadLocks.set(key, tail);
  await previous.catch(() => undefined);
  try {
    return await operation();
  } finally {
    release();
    if (chunkUploadLocks.get(key) === tail) chunkUploadLocks.delete(key);
  }
}

function assertChunkIdentity(uploadId: string, chunkIndex?: number, totalChunks?: number): void {
  if (!uploadId || !/^[a-zA-Z0-9_-]{1,128}$/.test(uploadId)) {
    throw new MediaError("شناسه آپلود نامعتبر است.");
  }
  if (
    chunkIndex !== undefined &&
    (!Number.isSafeInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= MAX_AUDIO_CHUNKS)
  ) {
    throw new MediaError("شمارهٔ بخش آپلود نامعتبر است.");
  }
  if (
    totalChunks !== undefined &&
    (!Number.isSafeInteger(totalChunks) || totalChunks < 1 || totalChunks > MAX_AUDIO_CHUNKS)
  ) {
    throw new MediaError("تعداد بخش‌های آپلود نامعتبر است.");
  }
}

async function readChunkManifest(tempDir: string): Promise<ChunkManifest | null> {
  try {
    const value = JSON.parse(await fs.readFile(path.join(tempDir, "manifest.json"), "utf8"));
    if (
      value?.version !== 1 ||
      !Number.isSafeInteger(value.totalChunks) ||
      typeof value.mimeType !== "string" ||
      typeof value.createdAt !== "number" ||
      typeof value.updatedAt !== "number" ||
      !value.received ||
      typeof value.received !== "object"
    ) {
      throw new Error("invalid manifest");
    }
    return value as ChunkManifest;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new MediaError("وضعیت آپلود ناقص یا نامعتبر است؛ آپلود را دوباره آغاز کنید.");
  }
}

async function writeChunkManifest(tempDir: string, manifest: ChunkManifest): Promise<void> {
  const temporary = path.join(tempDir, `manifest-${randomBytes(6).toString("hex")}.tmp`);
  await fs.writeFile(temporary, JSON.stringify(manifest), { flag: "wx" });
  await fs.rename(temporary, path.join(tempDir, "manifest.json"));
}

/** Save one tenant-bound audio chunk and charge its exact temporary bytes exactly once. */
export async function saveMediaChunk(
  tenantId: string,
  uploadId: string,
  chunkIndex: number,
  totalChunks: number,
  mimeType: string,
  chunkFile: Blob | File,
  reserveBytes: StorageDeltaCallback,
  releaseBytes: StorageDeltaCallback,
): Promise<{ duplicate: boolean; receivedBytes: number }> {
  assertTenantId(tenantId);
  assertChunkIdentity(uploadId, chunkIndex, totalChunks);
  if (chunkIndex >= totalChunks || !AUDIO_MIME_TYPES.has(mimeType)) {
    throw new MediaError("اطلاعات بخش آپلود نامعتبر است.");
  }
  if (chunkFile.size <= 0 || chunkFile.size > MAX_AUDIO_CHUNK_BYTES) {
    throw new MediaError("حجم هر بخش آپلود باید کمتر از ۵ مگابایت باشد.");
  }
  const tenantPrefix = tenantMediaPrefix(tenantId);
  const tempDir = path.join(MEDIA_ROOT, tenantPrefix, "temp", uploadId);
  const buffer = Buffer.from(await chunkFile.arrayBuffer());
  const checksum = createHash("sha256").update(buffer).digest("hex");
  return withChunkUploadLock(`${tenantId}:${uploadId}`, async () => {
    await ensureDir(tempDir);
    const now = Date.now();
    const manifest =
      (await readChunkManifest(tempDir)) ?? {
        version: 1 as const,
        totalChunks,
        mimeType,
        createdAt: now,
        updatedAt: now,
        received: {},
      };
    if (manifest.totalChunks !== totalChunks || manifest.mimeType !== mimeType) {
      throw new MediaError("مشخصات بخش‌ها با شروع این آپلود هماهنگ نیست.");
    }
    const existing = manifest.received[String(chunkIndex)];
    if (existing) {
      if (existing.size !== buffer.byteLength || existing.checksum !== checksum) {
        throw new MediaError("یک بخش تکراری با محتوای متفاوت دریافت شد.");
      }
      return {
        duplicate: true,
        receivedBytes: Object.values(manifest.received).reduce((sum, item) => sum + item.size, 0),
      };
    }
    const receivedBytes =
      Object.values(manifest.received).reduce((sum, item) => sum + item.size, 0) +
      buffer.byteLength;
    if (receivedBytes > MAX_AUDIO_BYTES) {
      throw new MediaError("حجم فایل صوتی بیش از ۸۰ مگابایت است.");
    }

    await reserveBytes(buffer.byteLength);
    const chunkPath = path.join(tempDir, `chunk_${chunkIndex}`);
    try {
      await fs.writeFile(chunkPath, buffer, { flag: "wx" });
      manifest.received[String(chunkIndex)] = { size: buffer.byteLength, checksum };
      manifest.updatedAt = now;
      await writeChunkManifest(tempDir, manifest);
    } catch (error) {
      await fs.unlink(chunkPath).catch(() => undefined);
      await releaseBytes(buffer.byteLength).catch(() => undefined);
      throw error;
    }
    return { duplicate: false, receivedBytes };
  });
}

/** Assemble only a complete, manifest-bound audio upload. Charged temp bytes become final bytes. */
export async function assembleMediaChunks(
  tenantId: string,
  uploadId: string,
  totalChunks: number,
  kind: MediaKind,
  mimeType: string,
  filenameHint?: string,
): Promise<string> {
  assertTenantId(tenantId);
  assertChunkIdentity(uploadId, undefined, totalChunks);
  if (kind !== "audio" || !AUDIO_MIME_TYPES.has(mimeType)) {
    throw new MediaError("نوع فایل صوتی پشتیبانی نمی‌شود.");
  }
  return withChunkUploadLock(`${tenantId}:${uploadId}`, async () => {
    const tenantPrefix = tenantMediaPrefix(tenantId);
    const tempDir = path.join(MEDIA_ROOT, tenantPrefix, "temp", uploadId);
    const manifest = await readChunkManifest(tempDir);
    if (
      !manifest ||
      manifest.totalChunks !== totalChunks ||
      manifest.mimeType !== mimeType ||
      Object.keys(manifest.received).length !== totalChunks ||
      Array.from({ length: totalChunks }, (_, index) => String(index)).some(
        (index) => !manifest.received[index],
      )
    ) {
      throw new MediaError("همهٔ بخش‌های فایل صوتی دریافت نشده‌اند.");
    }
    const ext = extFor(mimeType, filenameHint || "reading.wav");
    const filename = `${Date.now().toString(36)}-${randomBytes(6).toString("hex")}.${ext}`;
    const relPath = path.posix.join(tenantPrefix, kind, filename);
    const absTarget = path.join(MEDIA_ROOT, relPath);
    await ensureDir(path.join(MEDIA_ROOT, tenantPrefix, kind));

    const handle = await fs.open(absTarget, "wx");
    const writeStream = handle.createWriteStream();
    let totalBytes = 0;
    let signatureBytes = Buffer.alloc(0);
    try {
      for (let index = 0; index < totalChunks; index += 1) {
        const chunkBuf = await fs.readFile(path.join(tempDir, `chunk_${index}`));
        const expected = manifest.received[String(index)];
        const checksum = createHash("sha256").update(chunkBuf).digest("hex");
        if (chunkBuf.byteLength !== expected.size || checksum !== expected.checksum) {
          throw new MediaError("یکی از بخش‌های فایل صوتی آسیب دیده است.");
        }
        totalBytes += chunkBuf.byteLength;
        if (totalBytes > MAX_AUDIO_BYTES) {
          throw new MediaError("حجم فایل صوتی بیش از ۸۰ مگابایت است.");
        }
        if (signatureBytes.length < 16) {
          signatureBytes = Buffer.concat([signatureBytes, chunkBuf]).subarray(0, 16);
        }
        if (!writeStream.write(chunkBuf)) {
          await new Promise<void>((resolve) => writeStream.once("drain", resolve));
        }
      }
      await new Promise<void>((resolve, reject) => {
        writeStream.end((error?: Error | null) => (error ? reject(error) : resolve()));
      });
      assertAudioBytes(signatureBytes, mimeType);
    } catch (error) {
      writeStream.destroy();
      await handle.close().catch(() => undefined);
      await fs.unlink(absTarget).catch(() => undefined);
      throw error;
    }

    await fs.rm(tempDir, { recursive: true, force: true });
    return relPath;
  });
}

/** Cancel one incomplete upload after deleting its temporary bytes. */
export async function cancelMediaChunkUpload(
  tenantId: string,
  uploadId: string,
  releaseBytes: StorageDeltaCallback,
): Promise<number> {
  assertTenantId(tenantId);
  assertChunkIdentity(uploadId);
  const tempDir = path.join(MEDIA_ROOT, tenantMediaPrefix(tenantId), "temp", uploadId);
  return withChunkUploadLock(`${tenantId}:${uploadId}`, async () => {
    const manifest = await readChunkManifest(tempDir).catch(() => null);
    const bytes = manifest
      ? Object.values(manifest.received).reduce((sum, item) => sum + item.size, 0)
      : 0;
    await fs.rm(tempDir, { recursive: true, force: true });
    if (bytes > 0) await releaseBytes(bytes);
    return bytes;
  });
}

/** Best-effort expiry for abandoned uploads; only manifest-accounted bytes are released. */
export async function cleanupExpiredMediaChunkUploads(
  tenantId: string,
  releaseBytes: StorageDeltaCallback,
  now = Date.now(),
): Promise<void> {
  assertTenantId(tenantId);
  const tempRoot = path.join(MEDIA_ROOT, tenantMediaPrefix(tenantId), "temp");
  let entries: Dirent[];
  try {
    entries = await fs.readdir(tempRoot, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries.slice(0, 200)) {
    if (!entry.isDirectory() || !/^[a-zA-Z0-9_-]{1,128}$/.test(entry.name)) continue;
    const uploadDir = path.join(tempRoot, entry.name);
    const manifest = await readChunkManifest(uploadDir).catch(() => null);
    if (manifest && now - manifest.updatedAt > CHUNK_UPLOAD_EXPIRY_MS) {
      await cancelMediaChunkUpload(tenantId, entry.name, releaseBytes).catch(() => undefined);
    } else if (!manifest) {
      const stat = await fs.stat(uploadDir).catch(() => null);
      if (stat && now - stat.mtimeMs > CHUNK_UPLOAD_EXPIRY_MS) {
        // No valid manifest means no defensible quota delta. Remove only this validated tenant
        // upload directory and leave the counter untouched for reconciliation.
        await fs.rm(uploadDir, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  }
}

function stagedMediaDirectory(tenantId: string): string {
  return path.join(MEDIA_ROOT, tenantMediaPrefix(tenantId), "temp", "staged-media");
}

function stagedMediaMarkerName(relPath: string): string {
  return `${createHash("sha256").update(relPath).digest("hex")}.json`;
}

/** Register a quota-charged upload as an unclaimed, one-time reading asset. */
export async function registerStagedMedia(
  tenantId: string,
  relPath: string,
  byteSize: number,
): Promise<void> {
  if (!isTenantMediaPath(tenantId, relPath, "audio") || !Number.isSafeInteger(byteSize) || byteSize <= 0) {
    throw new MediaError("فایل موقت صوتی نامعتبر است.");
  }
  const directory = stagedMediaDirectory(tenantId);
  await ensureDir(directory);
  const marker = path.join(directory, stagedMediaMarkerName(relPath));
  const manifest: StagedMediaManifest = { version: 1, relPath, byteSize, createdAt: Date.now() };
  try {
    await fs.writeFile(marker, JSON.stringify(manifest), { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const existing = JSON.parse(await fs.readFile(marker, "utf8")) as StagedMediaManifest;
    if (existing.relPath !== relPath || existing.byteSize !== byteSize) {
      throw new MediaError("وضعیت فایل موقت صوتی نامعتبر است.");
    }
  }
}

/** Atomically acquire a staged path so concurrent Reading creates cannot share one file. */
export async function beginStagedMediaClaim(
  tenantId: string,
  relPath: string,
): Promise<StagedMediaClaim | null> {
  if (!isTenantMediaPath(tenantId, relPath, "audio")) return null;
  const directory = stagedMediaDirectory(tenantId);
  const source = path.join(directory, stagedMediaMarkerName(relPath));
  const claimed = `${source}.claim-${randomBytes(6).toString("hex")}`;
  try {
    await fs.rename(source, claimed);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  let manifest: StagedMediaManifest;
  try {
    manifest = JSON.parse(await fs.readFile(claimed, "utf8")) as StagedMediaManifest;
    if (
      manifest.version !== 1 ||
      manifest.relPath !== relPath ||
      !Number.isSafeInteger(manifest.byteSize) ||
      manifest.byteSize <= 0
    ) {
      throw new Error("invalid staged media manifest");
    }
  } catch (error) {
    await fs.rename(claimed, source).catch(() => undefined);
    throw new MediaError("وضعیت فایل موقت صوتی نامعتبر است.");
  }
  let settled = false;
  return {
    relPath,
    byteSize: manifest.byteSize,
    async commit() {
      if (settled) return;
      settled = true;
      await fs.unlink(claimed).catch(() => undefined);
    },
    async rollback() {
      if (settled) return;
      settled = true;
      await fs.rename(claimed, source).catch(() => undefined);
    },
  };
}

/**
 * Sweep expired one-time uploads. The route supplies a DB ownership proof before any media is
 * deleted, making crash recovery safe when a Reading committed just before its marker cleanup.
 */
export async function cleanupExpiredStagedMedia(
  tenantId: string,
  isOwned: (relPath: string) => Promise<boolean>,
  removeUnowned: (relPath: string) => Promise<void>,
  now = Date.now(),
): Promise<void> {
  const directory = stagedMediaDirectory(tenantId);
  let entries: Dirent[];
  try {
    entries = await fs.readdir(directory, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries.slice(0, 200)) {
    if (!entry.isFile() || !/^[a-f0-9]{64}\.json(?:\.claim-[a-f0-9]{12})?$/.test(entry.name)) {
      continue;
    }
    const marker = path.join(directory, entry.name);
    let manifest: StagedMediaManifest;
    try {
      manifest = JSON.parse(await fs.readFile(marker, "utf8")) as StagedMediaManifest;
    } catch {
      continue;
    }
    if (
      manifest.version !== 1 ||
      !isTenantMediaPath(tenantId, manifest.relPath, "audio") ||
      now - manifest.createdAt <= CHUNK_UPLOAD_EXPIRY_MS
    ) {
      continue;
    }
    if (await isOwned(manifest.relPath)) {
      await fs.unlink(marker).catch(() => undefined);
      continue;
    }
    await removeUnowned(manifest.relPath);
    await fs.unlink(marker).catch(() => undefined);
  }
}
