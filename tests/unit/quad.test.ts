import assert from "node:assert/strict";
import test from "node:test";
import {
  FULL_FRAME_CORNERS,
  isFullFrame,
  isImageFrame,
  normalizeCorners,
  orderCorners,
  polygonArea,
  rectifiedSize,
  rotatedRectCorners,
  scaleCorners,
  scoreQuad,
  type DocumentCorners,
} from "../../src/lib/quad";

const quad = (
  tl: [number, number],
  tr: [number, number],
  br: [number, number],
  bl: [number, number],
): DocumentCorners => ({
  tl: { x: tl[0], y: tl[1] },
  tr: { x: tr[0], y: tr[1] },
  br: { x: br[0], y: br[1] },
  bl: { x: bl[0], y: bl[1] },
});

test("orders scrambled points into tl/tr/br/bl", () => {
  const points = [
    { x: 90, y: 80 }, // br
    { x: 10, y: 20 }, // tl
    { x: 12, y: 78 }, // bl
    { x: 88, y: 18 }, // tr
  ];
  assert.deepEqual(orderCorners(points), quad([10, 20], [88, 18], [90, 80], [12, 78]));
});

test("orders a tilted page, where nearest-bounding-box matching would mislabel corners", () => {
  // A page rotated ~25°: every corner is far from the bounding box corner nearest to it.
  const points = [
    { x: 50, y: 10 },
    { x: 90, y: 50 },
    { x: 50, y: 90 },
    { x: 10, y: 50 },
  ];
  const ordered = orderCorners(points);
  assert.deepEqual(ordered.tl, { x: 50, y: 10 });
  assert.deepEqual(ordered.tr, { x: 90, y: 50 });
  assert.deepEqual(ordered.br, { x: 50, y: 90 });
  assert.deepEqual(ordered.bl, { x: 10, y: 50 });
});

test("rejects points that are not exactly four", () => {
  assert.throws(() => orderCorners([{ x: 0, y: 0 }]), /exactly four/);
});

test("computes polygon area with the shoelace formula", () => {
  assert.equal(polygonArea(quad([0, 0], [10, 0], [10, 4], [0, 4])), 40);
});

test("scores a full, square page higher than a small or skewed one", () => {
  const page = scoreQuad(quad([20, 20], [880, 30], [870, 1180], [30, 1170]), 900, 1200);
  const small = scoreQuad(quad([400, 500], [560, 500], [560, 700], [400, 700]), 900, 1200);
  assert.ok(page > 0.7, `expected a strong page score, got ${page}`);
  assert.equal(small, 0, "a quad covering under 10% of the frame is not a page");
  assert.ok(page > small);
});

test("rejects quads that cannot be a photographed page", () => {
  // A sliver with two very acute angles — typically a table edge or a shadow line.
  assert.equal(scoreQuad(quad([0, 0], [900, 0], [880, 60], [20, 40]), 900, 1200), 0);
  // Opposite edges too unequal for perspective alone to explain.
  assert.equal(scoreQuad(quad([100, 100], [800, 100], [500, 1100], [420, 1100]), 900, 1200), 0);
  // Degenerate: zero-length edge.
  assert.equal(scoreQuad(quad([100, 100], [100, 100], [800, 1000], [100, 1000]), 900, 1200), 0);
});

test("tolerates the perspective tilt of a page shot from an angle", () => {
  const tilted = scoreQuad(quad([120, 90], [790, 150], [860, 1120], [60, 1060]), 900, 1200);
  assert.ok(tilted > 0.5, `expected a tilted page to score well, got ${tilted}`);
});

test("derives rotated-rect corners without OpenCV", () => {
  const upright = rotatedRectCorners({
    center: { x: 50, y: 30 },
    size: { width: 40, height: 20 },
    angle: 0,
  });
  assert.deepEqual(upright, [
    { x: 30, y: 20 },
    { x: 70, y: 20 },
    { x: 70, y: 40 },
    { x: 30, y: 40 },
  ]);

  const turned = rotatedRectCorners({
    center: { x: 0, y: 0 },
    size: { width: 40, height: 20 },
    angle: 90,
  });
  const rounded = turned.map((point) => ({
    x: Math.round(point.x),
    y: Math.round(point.y),
  }));
  assert.deepEqual(rounded, [
    { x: 10, y: -20 },
    { x: 10, y: 20 },
    { x: -10, y: 20 },
    { x: -10, y: -20 },
  ]);
});

test("recognizes an untouched full-frame quad so saving can skip the warp", () => {
  assert.equal(isFullFrame(FULL_FRAME_CORNERS), true);
  assert.equal(isFullFrame(quad([0.004, 0], [1, 0.006], [1, 1], [0, 1])), true);
  assert.equal(isFullFrame(quad([0.08, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95])), false);
});

test("identifies the photo's own border, which otherwise outscores every real page", () => {
  // Regression: thresholding yields a contour tracing the image edge. Being a perfect rectangle
  // covering ~100% of the frame, it scores near 1.0 and beat the genuine page at 0.70, so
  // detection has to reject it while ranking rather than after choosing a winner.
  const frame = quad([0, 0], [674, 0], [674, 899], [0, 899]);
  const page = quad([140, 99], [567, 168], [508, 809], [84, 730]);

  assert.equal(isImageFrame(frame, 675, 900), true);
  assert.equal(isImageFrame(page, 675, 900), false);
  assert.ok(
    scoreQuad(frame, 675, 900) > scoreQuad(page, 675, 900),
    "the frame really does score higher — which is why it must be filtered, not out-scored",
  );
  assert.ok(scoreQuad(page, 675, 900) > 0.65);
});

test("round-trips between normalized and pixel coordinates", () => {
  const normalized = quad([0.1, 0.2], [0.9, 0.2], [0.9, 0.8], [0.1, 0.8]);
  assert.deepEqual(
    normalizeCorners(scaleCorners(normalized, 800, 600), 800, 600),
    normalized,
  );
});

test("sizes the rectified page from averaged opposite edges, capped at the limit", () => {
  assert.deepEqual(
    rectifiedSize(quad([0, 0], [400, 0], [400, 300], [0, 300]), 2400),
    { width: 400, height: 300 },
  );
  assert.deepEqual(
    rectifiedSize(quad([0, 0], [4000, 0], [4000, 3000], [0, 3000]), 2000),
    { width: 2000, height: 1500 },
  );
});
