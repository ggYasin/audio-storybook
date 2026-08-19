import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiError } from "../../src/lib/api";
import { assertBookRevision } from "../../src/lib/revisions";

describe("optimistic book revisions", () => {
  it("accepts a matching revision and the legacy omitted-revision window", () => {
    assert.doesNotThrow(() => assertBookRevision(7, 7));
    assert.doesNotThrow(() => assertBookRevision(7, undefined));
  });

  it("reports a stale revision as a conflict with the current revision", () => {
    assert.throws(
      () => assertBookRevision(8, 7),
      (error: unknown) =>
        error instanceof ApiError &&
        error.status === 409 &&
        error.payload?.currentRevision === 8,
    );
  });
});
