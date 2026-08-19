import assert from "node:assert/strict";
import test from "node:test";
import {
  imageOrdinalForSpread,
  normalizePlaybackProgress,
  spreadIndexForLegacyImageOrdinal,
} from "../../src/lib/progress";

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

test("legacy IMAGE ordinals follow canonical spreads across alignment blanks", () => {
  const spreads = [{ id: "spread-a" }, { id: "spread-b" }];
  const images = [
    { spreadId: "spread-a" },
    { spreadId: "spread-b" },
    { spreadId: "spread-b" },
  ];

  // floor(1 / 2) was 0, but ordinal 1 belongs to the second spread after a leading blank.
  assert.equal(spreadIndexForLegacyImageOrdinal(1, "SINGLE_PAGE", images, spreads), 1);
  assert.equal(imageOrdinalForSpread("spread-b", 1, "SINGLE_PAGE", images), 1);
  assert.equal(spreadIndexForLegacyImageOrdinal(99, "SINGLE_PAGE", images, spreads), 1);
});

test("legacy progress keeps a rolling-deployment fallback before spread IDs exist", () => {
  assert.equal(
    spreadIndexForLegacyImageOrdinal(
      3,
      "SINGLE_PAGE",
      [{ spreadId: null }, { spreadId: null }],
      [{ id: "spread-a" }],
    ),
    1,
  );
});
