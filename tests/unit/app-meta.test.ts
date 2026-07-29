import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { APP_CHANGELOG, APP_VERSION } from "../../src/lib/app-meta";

test("app version stays aligned with package metadata and the newest changelog entry", async () => {
  const packageJson = JSON.parse(
    await readFile(new URL("../../package.json", import.meta.url), "utf8"),
  ) as { version: string };

  assert.equal(APP_VERSION, packageJson.version);
  assert.equal(APP_CHANGELOG[0]?.version, APP_VERSION);
  assert.ok(APP_CHANGELOG[0]?.changes.length > 0);
});

test("changelog versions are unique semantic versions", () => {
  const versions = APP_CHANGELOG.map((release) => release.version);
  assert.equal(new Set(versions).size, versions.length);
  for (const version of versions) {
    assert.match(version, /^\d+\.\d+\.\d+$/);
  }
});
