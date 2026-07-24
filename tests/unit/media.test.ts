import assert from "node:assert/strict";
import test from "node:test";
import { resolveMediaPath, contentTypeForPath } from "../../src/lib/media";

test("resolveMediaPath accepts valid relative media paths", () => {
  const resolved = resolveMediaPath("covers/test-cover.jpg");
  assert.ok(resolved);
  assert.ok(resolved.endsWith("covers/test-cover.jpg") || resolved.endsWith("covers\\test-cover.jpg"));
});

test("resolveMediaPath rejects path traversal attempts", () => {
  assert.equal(resolveMediaPath("../../../etc/passwd"), null);
  assert.equal(resolveMediaPath("covers/../../secret.txt"), null);
  assert.equal(resolveMediaPath("..\\..\\windows\\system32"), null);
});

test("contentTypeForPath resolves correct MIME types", () => {
  assert.equal(contentTypeForPath("covers/item.jpg"), "image/jpeg");
  assert.equal(contentTypeForPath("pages/item.png"), "image/png");
  assert.equal(contentTypeForPath("audio/recording.mp3"), "audio/mpeg");
  assert.equal(contentTypeForPath("audio/voice.wav"), "audio/wav");
  assert.equal(contentTypeForPath("unknown/file.xyz"), "application/octet-stream");
});
