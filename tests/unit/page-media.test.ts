import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";

const mediaRoot = await mkdtemp(path.join(tmpdir(), "qeseh-page-media-"));
process.env.MEDIA_ROOT = mediaRoot;

const {
  assembleMediaChunks,
  cleanupExpiredMediaChunkUploads,
  deleteMedia,
  resolveMediaPath,
  saveMedia,
  saveMediaChunk,
  saveOriginalPageImage,
  saveProcessedPageImage,
} = await import("../../src/lib/media");

const tenantId = "tenant_page_media_test";

test.after(async () => {
  await rm(mediaRoot, { recursive: true, force: true });
});

test("page media is decoded, bounded, canonicalized, and thumbnailed", async () => {
  const input = await sharp({
    create: { width: 3200, height: 1800, channels: 3, background: "#f6e6c8" },
  })
    .png()
    .toBuffer();
  // The claimed MIME is deliberately wrong: validation must inspect the actual bytes.
  const file = new File([input], "scan.dat", { type: "application/octet-stream" });
  const stored = await saveProcessedPageImage(tenantId, file);
  const originalPath = await saveOriginalPageImage(tenantId, file);

  assert.ok(stored.imagePath.startsWith(`tenants/${tenantId}/pages/`));
  assert.ok(stored.thumbnailPath?.startsWith(`tenants/${tenantId}/page-thumbnails/`));
  assert.ok(originalPath.startsWith(`tenants/${tenantId}/page-originals/`));

  const imagePath = resolveMediaPath(stored.imagePath);
  const thumbnailPath = resolveMediaPath(stored.thumbnailPath!);
  const editablePath = resolveMediaPath(originalPath);
  assert.ok(imagePath && thumbnailPath && editablePath);

  const image = await sharp(imagePath).metadata();
  const thumbnail = await sharp(thumbnailPath).metadata();
  const editable = await sharp(editablePath).metadata();
  assert.equal(image.format, "jpeg");
  assert.equal(image.width, 2560);
  assert.equal(image.height, 1440);
  assert.ok((thumbnail.width ?? Infinity) <= 480);
  assert.ok((thumbnail.height ?? Infinity) <= 320);
  assert.ok((editable.width ?? Infinity) <= 4096);
  assert.match(stored.checksum, /^[a-f0-9]{64}$/);

  await Promise.all([
    deleteMedia(tenantId, stored.imagePath),
    deleteMedia(tenantId, stored.thumbnailPath),
    deleteMedia(tenantId, originalPath),
  ]);
});

test("page media rejects bytes that only claim to be an image", async () => {
  const fake = new File(["not an image"], "fake.jpg", { type: "image/jpeg" });
  await assert.rejects(
    () => saveProcessedPageImage(tenantId, fake),
    /تصویر سالم و قابل خواندن نیست/,
  );
});

function minimalWav(payloadBytes = 8): Buffer {
  const buffer = Buffer.alloc(44 + payloadBytes);
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + payloadBytes, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8_000, 24);
  buffer.writeUInt32LE(16_000, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(payloadBytes, 40);
  return buffer;
}

/** Node's Buffer can be backed by SharedArrayBuffer in its type declarations; Blob requires a
 * plain ArrayBuffer-backed view. Copying also keeps the fixture independent of later mutation. */
function blobBytes(input: Uint8Array): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(input);
}

test("audio uploads validate actual container bytes", async () => {
  const wav = minimalWav();
  const stored = await saveMedia(
    tenantId,
    "audio",
    new File([blobBytes(wav)], "voice.wav", { type: "audio/wav" }),
  );
  assert.match(stored, new RegExp(`^tenants/${tenantId}/audio/`));
  await deleteMedia(tenantId, stored);

  await assert.rejects(
    () =>
      saveMedia(
        tenantId,
        "audio",
        new File(["not audio"], "fake.wav", { type: "audio/wav" }),
      ),
    /محتوای فایل صوتی/,
  );
});

test("chunk uploads are quota-charged, idempotent, manifest-bound, and complete-only", async () => {
  const wav = minimalWav(32);
  const midpoint = Math.ceil(wav.byteLength / 2);
  let reserved = 0;
  const reserve = async (bytes: number) => {
    reserved += bytes;
  };
  const release = async (bytes: number) => {
    reserved -= bytes;
  };
  const uploadId = "unit-chunk-upload";
  const first = new Blob([blobBytes(wav.subarray(0, midpoint))]);
  const second = new Blob([blobBytes(wav.subarray(midpoint))]);

  const stored = await saveMediaChunk(
    tenantId,
    uploadId,
    0,
    2,
    "audio/wav",
    first,
    reserve,
    release,
  );
  assert.equal(stored.duplicate, false);
  assert.equal(reserved, first.size);
  const duplicate = await saveMediaChunk(
    tenantId,
    uploadId,
    0,
    2,
    "audio/wav",
    first,
    reserve,
    release,
  );
  assert.equal(duplicate.duplicate, true);
  assert.equal(reserved, first.size);
  await assert.rejects(
    () =>
      saveMediaChunk(
        tenantId,
        uploadId,
        0,
        2,
        "audio/wav",
        new Blob([blobBytes(Buffer.alloc(first.size, 7))]),
        reserve,
        release,
      ),
    /محتوای متفاوت/,
  );
  await assert.rejects(
    () => assembleMediaChunks(tenantId, uploadId, 2, "audio", "audio/wav"),
    /همهٔ بخش‌های فایل صوتی/,
  );

  await saveMediaChunk(
    tenantId,
    uploadId,
    1,
    2,
    "audio/wav",
    second,
    reserve,
    release,
  );
  assert.equal(reserved, wav.byteLength);
  const audioPath = await assembleMediaChunks(
    tenantId,
    uploadId,
    2,
    "audio",
    "audio/wav",
  );
  assert.ok(resolveMediaPath(audioPath));
  assert.equal(reserved, wav.byteLength, "assembled bytes keep the existing reservation");
  await deleteMedia(tenantId, audioPath);
});

test("expired incomplete chunks are deleted and their exact reservation is released", async () => {
  const uploadId = "unit-expired-upload";
  const first = new Blob([blobBytes(minimalWav().subarray(0, 20))]);
  let reserved = 0;
  await saveMediaChunk(
    tenantId,
    uploadId,
    0,
    2,
    "audio/wav",
    first,
    async (bytes) => {
      reserved += bytes;
    },
    async (bytes) => {
      reserved -= bytes;
    },
  );
  await cleanupExpiredMediaChunkUploads(
    tenantId,
    async (bytes) => {
      reserved -= bytes;
    },
    Date.now() + 25 * 60 * 60 * 1000,
  );
  assert.equal(reserved, 0);
});
