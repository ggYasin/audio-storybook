import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";

const mediaRoot = await mkdtemp(path.join(tmpdir(), "qeseh-page-media-"));
process.env.MEDIA_ROOT = mediaRoot;

const {
  deleteMedia,
  resolveMediaPath,
  saveOriginalPageImage,
  saveProcessedPageImage,
} = await import("../../src/lib/media");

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
  const stored = await saveProcessedPageImage(file);
  const originalPath = await saveOriginalPageImage(file);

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
    deleteMedia(stored.imagePath),
    deleteMedia(stored.thumbnailPath),
    deleteMedia(originalPath),
  ]);
});

test("page media rejects bytes that only claim to be an image", async () => {
  const fake = new File(["not an image"], "fake.jpg", { type: "image/jpeg" });
  await assert.rejects(
    () => saveProcessedPageImage(fake),
    /تصویر سالم و قابل خواندن نیست/,
  );
});
