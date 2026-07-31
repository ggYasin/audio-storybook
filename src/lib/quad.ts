/**
 * Pure quadrilateral geometry for the page scanner (docs/requirements.md §4.1 — page capture).
 *
 * Corners are stored in a fixed `tl → tr → br → bl` clockwise order. Coordinates are either
 * normalized (0…1, relative to the image box) or pixels; the two never mix inside one value, so
 * `scaleCorners` / `normalizeCorners` mark every conversion. Kept free of OpenCV and the DOM so
 * the scoring rules that decide "is this really a page?" stay unit-testable.
 */

export type DocumentPoint = { x: number; y: number };

export type DocumentCorners = {
  tl: DocumentPoint;
  tr: DocumentPoint;
  br: DocumentPoint;
  bl: DocumentPoint;
};

export type CornerName = keyof DocumentCorners;

/** Clockwise from the top-left, matching the field order of `DocumentCorners`. */
export const CORNER_NAMES: readonly CornerName[] = ["tl", "tr", "br", "bl"];

/**
 * The whole image. Used whenever detection declines to guess: an untouched quad then rectifies to
 * the original photo, so "we could not find the page" costs the parent nothing.
 */
export const FULL_FRAME_CORNERS: DocumentCorners = {
  tl: { x: 0, y: 0 },
  tr: { x: 1, y: 0 },
  br: { x: 1, y: 1 },
  bl: { x: 0, y: 1 },
};

export const cloneCorners = (corners: DocumentCorners): DocumentCorners => ({
  tl: { ...corners.tl },
  tr: { ...corners.tr },
  br: { ...corners.br },
  bl: { ...corners.bl },
});

export const cornerList = (corners: DocumentCorners): DocumentPoint[] => [
  corners.tl,
  corners.tr,
  corners.br,
  corners.bl,
];

export const distance = (first: DocumentPoint, second: DocumentPoint) =>
  Math.hypot(second.x - first.x, second.y - first.y);

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

export function scaleCorners(
  corners: DocumentCorners,
  width: number,
  height: number,
): DocumentCorners {
  return {
    tl: { x: corners.tl.x * width, y: corners.tl.y * height },
    tr: { x: corners.tr.x * width, y: corners.tr.y * height },
    br: { x: corners.br.x * width, y: corners.br.y * height },
    bl: { x: corners.bl.x * width, y: corners.bl.y * height },
  };
}

export function normalizeCorners(
  corners: DocumentCorners,
  width: number,
  height: number,
): DocumentCorners {
  const safeWidth = width || 1;
  const safeHeight = height || 1;
  return {
    tl: { x: corners.tl.x / safeWidth, y: corners.tl.y / safeHeight },
    tr: { x: corners.tr.x / safeWidth, y: corners.tr.y / safeHeight },
    br: { x: corners.br.x / safeWidth, y: corners.br.y / safeHeight },
    bl: { x: corners.bl.x / safeWidth, y: corners.bl.y / safeHeight },
  };
}

/** Shoelace area. Correct for any simple polygon, which a convex quad always is. */
export function polygonArea(corners: DocumentCorners): number {
  const points = cornerList(corners);
  let total = 0;
  for (let index = 0; index < 4; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % 4];
    total += current.x * next.y - next.x * current.y;
  }
  return Math.abs(total) / 2;
}

/**
 * Sorts four unordered points into `tl/tr/br/bl`.
 *
 * Sorting by the angle around the centroid gives a consistent ring (clockwise on screen, where y
 * grows downward); rotating that ring to start at the smallest `x + y` names the corners. This
 * survives rotation and perspective, unlike matching each point to the nearest bounding-box corner
 * — that older approach mislabels corners as soon as the page is tilted more than a few degrees.
 */
export function orderCorners(points: DocumentPoint[]): DocumentCorners {
  if (points.length !== 4) throw new Error("A quad needs exactly four points");
  const centerX = points.reduce((sum, point) => sum + point.x, 0) / 4;
  const centerY = points.reduce((sum, point) => sum + point.y, 0) / 4;
  const ring = [...points].sort(
    (first, second) =>
      Math.atan2(first.y - centerY, first.x - centerX) -
      Math.atan2(second.y - centerY, second.x - centerX),
  );
  let startIndex = 0;
  let smallestSum = Infinity;
  ring.forEach((point, index) => {
    const sum = point.x + point.y;
    if (sum < smallestSum) {
      smallestSum = sum;
      startIndex = index;
    }
  });
  const [tl, tr, br, bl] = [0, 1, 2, 3].map((offset) => ring[(startIndex + offset) % 4]);
  return { tl, tr, br, bl };
}

/**
 * The four corners of an OpenCV `RotatedRect`, computed here rather than through
 * `cv.RotatedRect.points` so this stays pure and testable.
 */
export function rotatedRectCorners(rect: {
  center: DocumentPoint;
  size: { width: number; height: number };
  angle: number;
}): DocumentPoint[] {
  const radians = (rect.angle * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const halfWidth = rect.size.width / 2;
  const halfHeight = rect.size.height / 2;
  return [
    [-halfWidth, -halfHeight],
    [halfWidth, -halfHeight],
    [halfWidth, halfHeight],
    [-halfWidth, halfHeight],
  ].map(([x, y]) => ({
    x: rect.center.x + x * cos - y * sin,
    y: rect.center.y + x * sin + y * cos,
  }));
}

/** A quad within `tolerance` of the whole image on every corner — i.e. nothing was detected. */
export function isFullFrame(corners: DocumentCorners, tolerance = 0.01): boolean {
  return CORNER_NAMES.every(
    (name) =>
      Math.abs(corners[name].x - FULL_FRAME_CORNERS[name].x) <= tolerance &&
      Math.abs(corners[name].y - FULL_FRAME_CORNERS[name].y) <= tolerance,
  );
}

/**
 * The same test for pixel-space corners.
 *
 * Thresholding a photo reliably produces one contour that traces the image border, and that quad
 * is geometrically flawless — full area, exact right angles — so it outscores every real page.
 * Candidates matching the frame have to be discarded while ranking, not afterwards, or the page
 * inside the photo never gets to win.
 */
export function isImageFrame(
  corners: DocumentCorners,
  width: number,
  height: number,
  tolerance = 0.01,
): boolean {
  return isFullFrame(normalizeCorners(corners, width, height), tolerance);
}

/**
 * Rates a candidate quad from 0 (reject) to 1 (a perfect page).
 *
 * A photographed page is large in frame, has near-right angles, and — because perspective only
 * ever shortens the far edge — has opposite edges of comparable length. Candidates that fail any
 * of those outright score 0, which is what keeps the detector from latching onto a table edge or a
 * shadow the way "largest contour wins" did.
 */
export function scoreQuad(
  corners: DocumentCorners,
  imageWidth: number,
  imageHeight: number,
): number {
  const imageArea = imageWidth * imageHeight;
  if (imageArea <= 0) return 0;

  const areaFraction = polygonArea(corners) / imageArea;
  if (areaFraction < 0.1 || areaFraction > 1.02) return 0;

  const points = cornerList(corners);
  let worstAngle = 1;
  for (let index = 0; index < 4; index += 1) {
    const previous = points[(index + 3) % 4];
    const current = points[index];
    const next = points[(index + 1) % 4];
    const toPrevious = { x: previous.x - current.x, y: previous.y - current.y };
    const toNext = { x: next.x - current.x, y: next.y - current.y };
    const lengths =
      Math.hypot(toPrevious.x, toPrevious.y) * Math.hypot(toNext.x, toNext.y);
    if (lengths === 0) return 0;
    const cosine = (toPrevious.x * toNext.x + toPrevious.y * toNext.y) / lengths;
    const degrees = (Math.acos(clamp(cosine, -1, 1)) * 180) / Math.PI;
    if (degrees < 50 || degrees > 130) return 0;
    worstAngle = Math.min(worstAngle, 1 - Math.abs(degrees - 90) / 40);
  }

  const top = distance(corners.tl, corners.tr);
  const bottom = distance(corners.bl, corners.br);
  const left = distance(corners.tl, corners.bl);
  const right = distance(corners.tr, corners.br);
  if (!top || !bottom || !left || !right) return 0;
  const horizontalBalance = Math.min(top, bottom) / Math.max(top, bottom);
  const verticalBalance = Math.min(left, right) / Math.max(left, right);
  if (horizontalBalance < 0.45 || verticalBalance < 0.45) return 0;

  return (
    Math.min(areaFraction, 1) * 0.45 +
    worstAngle * 0.35 +
    ((horizontalBalance + verticalBalance) / 2) * 0.2
  );
}

/**
 * Output size for a rectified page: each side averaged with the one opposite it, then capped at
 * `maxDimension` so a phone never has to allocate a 12-megapixel canvas.
 */
export function rectifiedSize(pixelCorners: DocumentCorners, maxDimension: number) {
  const width = Math.max(
    1,
    Math.round(
      (distance(pixelCorners.tl, pixelCorners.tr) +
        distance(pixelCorners.bl, pixelCorners.br)) /
        2,
    ),
  );
  const height = Math.max(
    1,
    Math.round(
      (distance(pixelCorners.tl, pixelCorners.bl) +
        distance(pixelCorners.tr, pixelCorners.br)) /
        2,
    ),
  );
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
