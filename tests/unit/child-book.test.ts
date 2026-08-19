import assert from "node:assert/strict";
import test from "node:test";
import {
  compileChildSpreads,
  compileSpreadCues,
  legacyPageIndexForSpread,
  legacySpreadIndexForPage,
  progressSpreadIndex,
  isChildReadingReady,
  spreadIndexForTime,
} from "../../src/lib/childBook";

test("pairs legacy single-page images right then left and pads an odd final spread", () => {
  const spreads = compileChildSpreads({
    pages: [
      { id: "a", index: 0, imageUrl: "/a" },
      { id: "b", index: 1, imageUrl: "/b" },
      { id: "c", index: 2, imageUrl: "/c" },
    ],
  });

  assert.equal(spreads.length, 2);
  assert.equal(spreads[0].right.id, "a");
  assert.equal(spreads[0].left.id, "b");
  assert.equal(spreads[1].right.id, "c");
  assert.equal(spreads[1].left.kind, "BLANK");
});

test("legacy progress indexes count image leaves instead of alignment blanks", () => {
  const image = (id: string, side: "RIGHT" | "LEFT") => ({
    id,
    index: 0,
    side,
    kind: "IMAGE" as const,
    blankRole: null,
    imageUrl: `/${id}`,
    thumbnailUrl: null,
    gutterRatio: null,
  });
  const blank = (id: string, side: "RIGHT" | "LEFT") => ({
    id,
    index: 0,
    side,
    kind: "BLANK" as const,
    blankRole: "ALIGNMENT" as const,
    imageUrl: null,
    thumbnailUrl: null,
    gutterRatio: null,
  });
  const spreads = compileChildSpreads({
    pageMode: "SINGLE_PAGE",
    pages: [],
    spreads: [
      { id: "s0", index: 0, right: blank("b0", "RIGHT"), left: image("a", "LEFT"), full: null },
      { id: "s1", index: 1, right: image("b", "RIGHT"), left: image("c", "LEFT"), full: null },
      { id: "s2", index: 2, right: blank("b1", "RIGHT"), left: blank("b2", "LEFT"), full: null },
    ],
  });

  assert.equal(legacyPageIndexForSpread(0, "SINGLE_PAGE", spreads), 0);
  assert.equal(legacyPageIndexForSpread(1, "SINGLE_PAGE", spreads), 1);
  assert.equal(legacyPageIndexForSpread(2, "SINGLE_PAGE", spreads), 2);
  assert.equal(legacyPageIndexForSpread(2, "DOUBLE_SPREAD", spreads), 2);
  assert.equal(legacySpreadIndexForPage(0, "SINGLE_PAGE", spreads), 0);
  assert.equal(legacySpreadIndexForPage(1, "SINGLE_PAGE", spreads), 1);
  assert.equal(legacySpreadIndexForPage(2, "SINGLE_PAGE", spreads), 2);
});

test("direct player readiness requires a published matching layout and complete stable cues", () => {
  const full = {
    id: "wide",
    index: 0,
    side: "FULL" as const,
    kind: "IMAGE" as const,
    blankRole: null,
    imageUrl: "/wide",
    thumbnailUrl: null,
    gutterRatio: 0.5,
  };
  const spreads = compileChildSpreads({
    pageMode: "DOUBLE_SPREAD",
    pages: [],
    spreads: [{ id: "s1", index: 0, right: null, left: null, full }],
  });
  const book = {
    id: "book",
    schemaVersion: 2 as const,
    publicationStatus: "PUBLISHED" as const,
    layoutRevision: 3,
  };
  const reading = {
    bookId: "book",
    timingStatus: "READY" as const,
    timedLayoutRevision: 3,
    durationSec: 20,
    cues: [{ spreadId: "s1", spreadIndex: 0, timeSec: 0 }],
  };
  assert.equal(isChildReadingReady(book, reading, spreads, reading.cues), true);
  assert.equal(
    isChildReadingReady(book, { ...reading, timedLayoutRevision: 2 }, spreads, reading.cues),
    false,
  );
  assert.equal(isChildReadingReady(book, { ...reading, cues: [] }, spreads, []), false);
  assert.equal(isChildReadingReady(book, reading, [], reading.cues), false);
});

test("compiles a double-spread image into two clipped leaves", () => {
  const full = {
    id: "wide",
    index: 0,
    side: "FULL" as const,
    kind: "IMAGE" as const,
    blankRole: null,
    imageUrl: "/wide",
    thumbnailUrl: "/wide-thumb",
    gutterRatio: 0.48,
  };
  const spreads = compileChildSpreads({
    pageMode: "DOUBLE_SPREAD",
    pages: [],
    spreads: [{ id: "s1", index: 0, right: null, left: null, full }],
  });

  assert.equal(spreads[0].right.imageUrl, "/wide");
  assert.equal(spreads[0].right.crop, "RIGHT_HALF");
  assert.equal(spreads[0].left.crop, "LEFT_HALF");
});

test("collapses legacy page timestamps into one earliest cue per spread", () => {
  const spreads = compileChildSpreads({
    pages: [
      { id: "a", index: 0, imageUrl: "/a" },
      { id: "b", index: 1, imageUrl: "/b" },
      { id: "c", index: 2, imageUrl: "/c" },
    ],
  });
  const cues = compileSpreadCues(
    {
      syncPoints: [
        { pageIndex: 0, timeSec: 0 },
        { pageIndex: 1, timeSec: 5 },
        { pageIndex: 2, timeSec: 10 },
      ],
    },
    spreads,
    "SINGLE_PAGE",
  );

  assert.deepEqual(
    cues.map(({ spreadIndex, timeSec }) => ({ spreadIndex, timeSec })),
    [
      { spreadIndex: 0, timeSec: 0 },
      { spreadIndex: 1, timeSec: 10 },
    ],
  );
  assert.equal(spreadIndexForTime(9.9, cues, spreads.length), 0);
  assert.equal(spreadIndexForTime(10, cues, spreads.length), 1);
});

test("restores by stable spread id before any legacy page index", () => {
  const spreads = compileChildSpreads({
    pages: [
      { id: "a", index: 0, imageUrl: "/a" },
      { id: "b", index: 1, imageUrl: "/b" },
      { id: "c", index: 2, imageUrl: "/c" },
    ],
  });
  assert.equal(
    progressSpreadIndex(
      { spreadId: spreads[1].id, spreadIndex: 0, pageIndex: 0 },
      spreads,
      "SINGLE_PAGE",
    ),
    1,
  );
});

test("falls back to the first spread when a legacy checkpoint has no numeric index", () => {
  const spreads = compileChildSpreads({
    pages: [{ id: "a", index: 0, imageUrl: "/a" }],
  });
  assert.equal(
    progressSpreadIndex({ pageIndex: Number.NaN }, spreads, "SINGLE_PAGE"),
    0,
  );
});
