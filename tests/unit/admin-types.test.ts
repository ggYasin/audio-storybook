import assert from "node:assert/strict";
import test from "node:test";
import { formatBytesFa, quotaPercent, redactAuditMetadata, toQueryString } from "../../src/lib/admin-types";

test("admin quota percentages are bounded and handle invalid limits", () => {
  assert.equal(quotaPercent(25, 100), 25);
  assert.equal(quotaPercent(200, 100), 100);
  assert.equal(quotaPercent(-4, 100), 0);
  assert.equal(quotaPercent(4, 0), 100);
});

test("admin audit metadata redacts credential-like values recursively", () => {
  assert.deepEqual(redactAuditMetadata({ token: "secret", nested: { password: "no", safe: "yes" } }), {
      token: "[پنهان‌شده]",
      nested: { password: "[پنهان‌شده]", safe: "yes" },
  });
});

test("admin byte formatting uses readable Persian units", () => {
  assert.match(formatBytesFa(1024 * 1024), /مگابایت/);
  assert.match(formatBytesFa(0), /بایت/);
});

test("admin query serialization omits empty and ALL filters", () => {
  const query = toQueryString({ q: "کتاب", status: "ALL", page: 2, ignored: undefined });
  const params = new URLSearchParams(query.slice(1));
  assert.equal(params.get("q"), "کتاب");
  assert.equal(params.get("page"), "2");
  assert.equal(params.has("status"), false);
});
