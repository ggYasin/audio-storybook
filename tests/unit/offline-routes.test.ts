import assert from "node:assert/strict";
import test from "node:test";
import { offlineApiCacheKind } from "../../src/lib/offline-routes";

test("offline cache routing is an explicit child-story allowlist", () => {
  assert.equal(offlineApiCacheKind("/api/books/book_1"), "package");
  assert.equal(offlineApiCacheKind("/api/readings/reading_1"), "package");
  assert.equal(offlineApiCacheKind("/api/books"), "library");
  assert.equal(offlineApiCacheKind("/api/groups/group_1"), "library");
  assert.equal(offlineApiCacheKind("/api/progress"), "library");

  for (const sensitive of [
    "/api/auth/session",
    "/api/auth/password",
    "/api/admin/tenants",
    "/api/admin/audit",
    "/api/tenants/tenant_1/members",
    "/api/invitations/token",
    "/api/password-resets/token",
    "/api/media/tenants/tenant_1/audio/file.wav",
  ]) {
    assert.equal(offlineApiCacheKind(sensitive), null, sensitive);
  }
});
