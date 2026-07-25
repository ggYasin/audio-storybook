import assert from "node:assert/strict";
import test from "node:test";
import { normalizePlaybackProgress } from "../../src/lib/progress";

test("playback progress is clamped to the story duration and final page", () => {
  assert.deepEqual(
    normalizePlaybackProgress(
      { positionSec: 500, pageIndex: 99, completed: false },
      120,
      8,
    ),
    { positionSec: 120, pageIndex: 7, completed: false },
  );
});

test("playback progress handles empty stories and invalid numeric state safely", () => {
  assert.deepEqual(
    normalizePlaybackProgress(
      { positionSec: Number.NaN, pageIndex: -12, completed: true },
      Number.NaN,
      0,
    ),
    { positionSec: 0, pageIndex: 0, completed: true },
  );
});
