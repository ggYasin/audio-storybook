import assert from "node:assert/strict";
import test from "node:test";
import { hashPassword, verifyCredentials } from "../../src/lib/auth";

test("hashPassword produces valid scrypt format", () => {
  const hash = hashPassword("secret123");
  assert.ok(hash.startsWith("scrypt:"));
  const parts = hash.split(":");
  assert.equal(parts.length, 3);
});

test("verifyCredentials evaluates APP_PASSWORD correctly", () => {
  process.env.APP_USERNAME = "admin";
  process.env.APP_PASSWORD = "my-secure-password";
  delete process.env.APP_PASSWORD_HASH;

  assert.equal(verifyCredentials("admin", "my-secure-password"), true);
  assert.equal(verifyCredentials("admin", "wrong-password"), false);
  assert.equal(verifyCredentials("otheruser", "my-secure-password"), false);
});

test("verifyCredentials evaluates APP_PASSWORD_HASH correctly", () => {
  process.env.APP_USERNAME = "parent";
  process.env.APP_PASSWORD_HASH = hashPassword("secret-pass");
  delete process.env.APP_PASSWORD;

  assert.equal(verifyCredentials("parent", "secret-pass"), true);
  assert.equal(verifyCredentials("parent", "wrong-pass"), false);
});
