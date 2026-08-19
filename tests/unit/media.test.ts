import assert from "node:assert/strict";
import test from "node:test";
import {
  contentTypeForPath,
  resolveMediaPath,
  resolveOwnedLegacyMediaPath,
  resolveTenantMediaPath,
  tenantMediaPrefix,
} from "../../src/lib/media";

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

test("tenant media paths are exact namespaces and reject cross-tenant reads", () => {
  assert.equal(tenantMediaPrefix("tenant_alpha"), "tenants/tenant_alpha");
  const own = resolveTenantMediaPath("tenant_alpha", "tenants/tenant_alpha/covers/item.jpg");
  assert.ok(own?.endsWith("tenants/tenant_alpha/covers/item.jpg"));
  assert.equal(
    resolveTenantMediaPath("tenant_alpha", "tenants/tenant_beta/covers/item.jpg"),
    null,
  );
  assert.equal(resolveTenantMediaPath("tenant_alpha", "covers/legacy.jpg"), null);
  assert.equal(resolveTenantMediaPath("../alpha", "tenants/../alpha/covers/item.jpg"), null);
});

test("only the deterministic migrated tenant can resolve a proven legacy media path", () => {
  assert.ok(resolveOwnedLegacyMediaPath("tenant_legacy", "pages/old.jpg"));
  assert.equal(resolveOwnedLegacyMediaPath("tenant_alpha", "pages/old.jpg"), null);
  assert.equal(
    resolveOwnedLegacyMediaPath("tenant_legacy", "tenants/tenant_beta/pages/old.jpg"),
    null,
  );
  assert.equal(resolveOwnedLegacyMediaPath("tenant_legacy", "temp/upload/chunk_1"), null);
});

test("contentTypeForPath resolves correct MIME types", () => {
  assert.equal(contentTypeForPath("covers/item.jpg"), "image/jpeg");
  assert.equal(contentTypeForPath("pages/item.png"), "image/png");
  assert.equal(contentTypeForPath("audio/recording.mp3"), "audio/mpeg");
  assert.equal(contentTypeForPath("audio/voice.wav"), "audio/wav");
  assert.equal(contentTypeForPath("unknown/file.xyz"), "application/octet-stream");
});
