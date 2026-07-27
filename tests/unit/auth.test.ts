import assert from "node:assert/strict";
import test from "node:test";
import { hashPassword, verifyEnvironmentPassword, verifyPasswordHash } from "../../src/lib/auth";

test("hashPassword produces valid scrypt format", () => {
  const hash = hashPassword("secret123");
  assert.ok(hash.startsWith("scrypt:"));
  const parts = hash.split(":");
  assert.equal(parts.length, 3);
});

test("verifyEnvironmentPassword evaluates APP_PASSWORD correctly", () => {
  process.env.APP_USERNAME = "admin";
  process.env.APP_PASSWORD = "my-secure-password";
  delete process.env.APP_PASSWORD_HASH;

  assert.equal(verifyEnvironmentPassword("admin", "my-secure-password"), true);
  assert.equal(verifyEnvironmentPassword("admin", "wrong-password"), false);
  assert.equal(verifyEnvironmentPassword("otheruser", "my-secure-password"), false);
});

test("verifyPasswordHash verifies a generated scrypt hash", () => {
  const hash = hashPassword("secret-pass");
  assert.equal(verifyPasswordHash("secret-pass", hash), true);
  assert.equal(verifyPasswordHash("wrong-pass", hash), false);
});
