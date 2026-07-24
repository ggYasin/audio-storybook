import assert from "node:assert/strict";
import test from "node:test";
import { shiftSyncPoints } from "../../src/lib/sync";

test("shifts timestamps relative to a trimmed start", () => {
  assert.deepEqual(
    shiftSyncPoints(
      [
        { pageIndex: 0, timeSec: 0 },
        { pageIndex: 1, timeSec: 3.25 },
        { pageIndex: 2, timeSec: 8 },
      ],
      2,
      8,
      3,
    ),
    [
      { pageIndex: 0, timeSec: 0 },
      { pageIndex: 1, timeSec: 1.25 },
      { pageIndex: 2, timeSec: 6 },
    ],
  );
});

test("clamps points before the new start and drops points after the new end", () => {
  assert.deepEqual(
    shiftSyncPoints(
      [
        { pageIndex: 0, timeSec: 0 },
        { pageIndex: 1, timeSec: 1 },
        { pageIndex: 2, timeSec: 12 },
      ],
      4,
      5,
      3,
    ),
    [
      { pageIndex: 0, timeSec: 0 },
      { pageIndex: 1, timeSec: 0 },
    ],
  );
});

test("filters pages outside the book and always anchors page zero", () => {
  assert.deepEqual(
    shiftSyncPoints(
      [
        { pageIndex: 1, timeSec: 4 },
        { pageIndex: 7, timeSec: 5 },
      ],
      1,
      10,
      2,
    ),
    [
      { pageIndex: 0, timeSec: 0 },
      { pageIndex: 1, timeSec: 3 },
    ],
  );
});
