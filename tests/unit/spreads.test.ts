import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assertExactLayoutOrder,
  assertReadyCueTimeline,
  compileSpreadLayout,
  remapPlaybackProgressLocation,
} from "../../src/lib/spreads";
import {
  deriveSpreadCuesFromLegacy,
  legacySyncPointsFromCues,
} from "../../src/lib/cues";

const image = (id: string) => ({ id, kind: "IMAGE" as const, blankRole: null });
const alignment = (id: string) => ({
  id,
  kind: "BLANK" as const,
  blankRole: "ALIGNMENT" as const,
});

describe("spread-first layout", () => {
  it("pairs single-page items right then left and supplies only final padding", () => {
    assert.deepEqual(
      compileSpreadLayout("SINGLE_PAGE", [image("a"), image("b"), image("c")], "pad"),
      [
        { items: [{ id: "a", side: "RIGHT" }, { id: "b", side: "LEFT" }] },
        { items: [{ id: "c", side: "RIGHT" }, { id: "pad", side: "LEFT" }] },
      ],
    );
  });

  it("lets an alignment blank intentionally shift pairings", () => {
    assert.deepEqual(
      compileSpreadLayout("SINGLE_PAGE", [alignment("blank"), image("a"), image("b")], "pad"),
      [
        { items: [{ id: "blank", side: "RIGHT" }, { id: "a", side: "LEFT" }] },
        { items: [{ id: "b", side: "RIGHT" }, { id: "pad", side: "LEFT" }] },
      ],
    );
  });

  it("rejects blank-only spreads and blanks in double-spread books", () => {
    assert.throws(() =>
      compileSpreadLayout("SINGLE_PAGE", [alignment("a"), alignment("b")]),
    );
    assert.throws(() => compileSpreadLayout("DOUBLE_SPREAD", [alignment("a")]));
  });

  it("compiles every photographed double spread into one FULL slot", () => {
    assert.deepEqual(compileSpreadLayout("DOUBLE_SPREAD", [image("wide-a"), image("wide-b")]), [
      { items: [{ id: "wide-a", side: "FULL" }] },
      { items: [{ id: "wide-b", side: "FULL" }] },
    ]);
  });

  it("accepts only an exact, unique layout permutation", () => {
    assert.doesNotThrow(() => assertExactLayoutOrder(["a", "b", "c"], ["c", "a", "b"]));
    assert.throws(() => assertExactLayoutOrder(["a", "b"], ["a", "a"]));
    assert.throws(() => assertExactLayoutOrder(["a", "b"], ["a"]));
    assert.throws(() => assertExactLayoutOrder(["a", "b"], ["a", "foreign"]));
  });
});

describe("spread timing contract", () => {
  const spreads = [
    {
      id: "s0",
      index: 0,
      pages: [
        { id: "blank", index: 0, side: "RIGHT" as const, kind: "BLANK" as const },
        { id: "a", index: 1, side: "LEFT" as const, kind: "IMAGE" as const },
      ],
    },
    {
      id: "s1",
      index: 1,
      pages: [
        { id: "b", index: 2, side: "RIGHT" as const, kind: "IMAGE" as const },
        { id: "c", index: 3, side: "LEFT" as const, kind: "IMAGE" as const },
      ],
    },
  ];

  it("maps legacy image ordinals through alignment blanks", () => {
    const cues = deriveSpreadCuesFromLegacy(spreads, [
      { pageIndex: 0, timeSec: 0 },
      { pageIndex: 1, timeSec: 5 },
      { pageIndex: 2, timeSec: 9 },
    ]);
    assert.deepEqual(cues, [
      { spreadId: "s0", timeSec: 0 },
      { spreadId: "s1", timeSec: 5 },
    ]);
    assert.deepEqual(legacySyncPointsFromCues(spreads, cues), [
      { pageIndex: 0, timeSec: 0 },
      { pageIndex: 1, timeSec: 5 },
    ]);
  });

  it("requires complete, increasing, in-range cues anchored at zero", () => {
    assert.doesNotThrow(() =>
      assertReadyCueTimeline(
        spreads,
        [
          { spreadId: "s0", timeSec: 0 },
          { spreadId: "s1", timeSec: 5 },
        ],
        10,
      ),
    );
    assert.throws(() =>
      assertReadyCueTimeline(spreads, [{ spreadId: "s0", timeSec: 0 }], 10),
    );
    assert.throws(() =>
      assertReadyCueTimeline(
        spreads,
        [
          { spreadId: "s0", timeSec: 0 },
          { spreadId: "s1", timeSec: 0 },
        ],
        10,
      ),
    );
  });
});

describe("playback checkpoint remapping", () => {
  const next = [
    { id: "next-0", index: 0, pageIds: ["a", "blank"], imageOrdinals: [0] },
    { id: "stable", index: 1, pageIds: ["b", "c"], imageOrdinals: [1, 2] },
    { id: "next-2", index: 2, pageIds: ["d", "e"], imageOrdinals: [3, 4] },
  ];

  it("keeps a stable spread and refreshes its IMAGE-only compatibility ordinal", () => {
    assert.deepEqual(
      remapPlaybackProgressLocation(
        { spreadId: "stable", spreadIndex: 0, pageIds: ["b", "c"] },
        next,
      ),
      { spreadId: "stable", spreadIndex: 1, pageIndex: 1 },
    );
  });

  it("moves a deleted spread to the new spread containing its surviving photographed page", () => {
    assert.deepEqual(
      remapPlaybackProgressLocation(
        { spreadId: "old", spreadIndex: 0, pageIds: ["d", "removed-blank"] },
        next,
      ),
      { spreadId: "next-2", spreadIndex: 2, pageIndex: 3 },
    );
  });

  it("uses the nearest remaining spread only when no former page survives", () => {
    assert.deepEqual(
      remapPlaybackProgressLocation(
        { spreadId: "deleted", spreadIndex: 2, pageIds: ["removed"] },
        next.slice(0, 2),
      ),
      { spreadId: "stable", spreadIndex: 1, pageIndex: 1 },
    );
  });
});
