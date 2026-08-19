import assert from "node:assert/strict";
import test from "node:test";
import { initializeSpreadCues } from "../../src/lib/cue-suggestions";
import type { ChildSpread } from "../../src/lib/childBook";

const spreads = ["a", "b", "c", "d"].map(
  (id, index): ChildSpread => ({
    id,
    index,
    source: "SINGLE_PAGE",
    right: {
      id: `${id}:right`,
      kind: "BLANK",
      imageUrl: null,
      thumbnailUrl: null,
      crop: "FULL_PAGE",
      label: "",
      explicitBlank: true,
    },
    left: {
      id: `${id}:left`,
      kind: "BLANK",
      imageUrl: null,
      thumbnailUrl: null,
      crop: "FULL_PAGE",
      label: "",
      explicitBlank: true,
    },
  }),
);

test("attached cues win and orphan suggestions fill the nearest available spreads", () => {
  const result = initializeSpreadCues(
    spreads,
    [{ spreadId: "b", spreadIndex: 99, timeSec: 7 }],
    [
      { previousSpreadIndex: 1, timeSec: 5, spreadSignature: "old-b" },
      { previousSpreadIndex: 2, timeSec: 12, spreadSignature: "old-c" },
    ],
  );

  assert.deepEqual(
    result.cues.map((cue) => [cue.spreadId, cue.spreadIndex, cue.timeSec]),
    [
      ["b", 1, 7],
      ["c", 2, 5],
      ["d", 3, 12],
    ],
  );
  assert.deepEqual(result.suggestedSpreadIds, ["c", "d"]);
});

test("ignores invalid cues and never invents more suggestions than unfilled spreads", () => {
  const result = initializeSpreadCues(
    spreads.slice(0, 2),
    [{ spreadId: "missing", spreadIndex: 0, timeSec: 0 }],
    [
      { previousSpreadIndex: 0, timeSec: Number.NaN, spreadSignature: "invalid" },
      { previousSpreadIndex: 0, timeSec: -2, spreadSignature: "one" },
      { previousSpreadIndex: 1, timeSec: 3, spreadSignature: "two" },
      { previousSpreadIndex: 2, timeSec: 9, spreadSignature: "extra" },
    ],
  );

  assert.equal(result.cues.length, 2);
  assert.equal(result.cues[0].timeSec, 0);
  assert.equal(result.suggestedSpreadIds.length, 2);
});
