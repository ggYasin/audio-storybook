import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_CAPTURE_RECIPE,
  assessFrameQuality,
  captureEnhancementProfile,
  frameDifference,
  gutterGuide,
  gutterRatioFromPoint,
  hashDistance,
  moveCaptureItem,
  normalizeCaptureRecipe,
  normalizeGutter,
  perceptualHash,
  recipeForExistingPage,
  rotateRecipe,
} from "../../src/lib/capture-studio";
import { captureDraftKey } from "../../src/lib/capture-drafts";
import { captureEditRecipeSchema } from "../../src/lib/validation";

test("normalizes persisted capture recipes at the trust boundary", () => {
  const recipe = normalizeCaptureRecipe({
    rotation: 13 as 90,
    gutter: 2,
    intensity: -4,
    preset: "unknown" as "auto",
    corners: {
      tl: { x: -2, y: 0.1 },
      tr: { x: 1.4, y: 0.2 },
      br: { x: 0.9, y: 3 },
      bl: { x: Number.NaN, y: 0.8 },
    },
  });

  assert.equal(recipe.rotation, 0);
  assert.equal(recipe.gutter, 0.75);
  assert.equal(recipe.intensity, 0);
  assert.equal(recipe.preset, "auto");
  assert.deepEqual(recipe.corners.tl, { x: 0, y: 0.1 });
  assert.deepEqual(recipe.corners.tr, { x: 1, y: 0.2 });
  assert.deepEqual(recipe.corners.br, { x: 0.9, y: 1 });
  assert.deepEqual(recipe.corners.bl, { x: 0, y: 0.8 });
});

test("server recipe validation accepts only bounded, known scanner instructions", () => {
  assert.equal(captureEditRecipeSchema.safeParse(DEFAULT_CAPTURE_RECIPE).success, true);
  assert.equal(
    captureEditRecipeSchema.safeParse({
      ...DEFAULT_CAPTURE_RECIPE,
      preset: "script",
    }).success,
    false,
  );
  assert.equal(
    captureEditRecipeSchema.safeParse({
      ...DEFAULT_CAPTURE_RECIPE,
      corners: {
        ...DEFAULT_CAPTURE_RECIPE.corners,
        tl: { x: -1, y: 0 },
      },
    }).success,
    false,
  );
  assert.equal(
    captureEditRecipeSchema.safeParse({
      ...DEFAULT_CAPTURE_RECIPE,
      serverPath: "/storage/private",
    }).success,
    false,
  );
});

test("enhancement profiles are deterministic, bounded, and preserve the original preset", () => {
  assert.deepEqual(captureEnhancementProfile("original", 1), {
    localContrast: 0,
    claheClip: 1,
    sharpen: 0,
    desaturate: 0,
    adaptiveBw: false,
  });
  const mild = captureEnhancementProfile("clear", 0.25);
  const strong = captureEnhancementProfile("clear", 1);
  assert.ok(strong.localContrast > mild.localContrast);
  assert.ok(strong.claheClip > mild.claheClip);
  assert.ok(strong.sharpen > mild.sharpen);
  assert.ok(strong.localContrast <= 1);
  assert.equal(captureEnhancementProfile("bw", 0.7).adaptiveBw, true);
});

test("keeps a double-page gutter in a usable central band", () => {
  assert.equal(normalizeGutter(0.1), 0.25);
  assert.equal(normalizeGutter(0.44), 0.44);
  assert.equal(normalizeGutter(0.99), 0.75);
});

test("projects a rectified gutter onto a skewed photographed spread", () => {
  const corners = {
    tl: { x: 0.12, y: 0.18 },
    tr: { x: 0.91, y: 0.08 },
    br: { x: 0.84, y: 0.88 },
    bl: { x: 0.06, y: 0.78 },
  };
  const guide = gutterGuide(corners, 0.42);

  assert.ok(Math.abs(guide.top.x - (0.12 + (0.91 - 0.12) * 0.42)) < 1e-9);
  assert.ok(Math.abs(guide.bottom.x - (0.06 + (0.84 - 0.06) * 0.42)) < 1e-9);
  assert.ok(Math.abs(gutterRatioFromPoint(corners, guide.midpoint) - 0.42) < 0.002);
});

test("clamps divider pointer positions to the usable central band", () => {
  const corners = DEFAULT_CAPTURE_RECIPE.corners;
  assert.equal(gutterRatioFromPoint(corners, { x: -2, y: 0.5 }), 0.25);
  assert.equal(gutterRatioFromPoint(corners, { x: 4, y: 0.5 }), 0.75);
});

test("saved-page re-edit uses the retained source recipe, not the normalized rendition gutter", () => {
  const recipe = recipeForExistingPage(
    { ...DEFAULT_CAPTURE_RECIPE, gutter: 0.41, preset: "color" },
    0.5,
  );
  assert.equal(recipe.gutter, 0.41);
  assert.equal(recipe.preset, "color");
  assert.equal(recipeForExistingPage(null, 0.56).gutter, 0.56);
});

test("rotates only in quarter turns without mutating the source recipe", () => {
  const original = normalizeCaptureRecipe(DEFAULT_CAPTURE_RECIPE);
  const left = rotateRecipe(original, -1);
  const right = rotateRecipe(left, 1);
  assert.equal(original.rotation, 0);
  assert.equal(left.rotation, 270);
  assert.equal(right.rotation, 0);
});

test("moves capture items immutably and rejects invalid moves", () => {
  const original = ["a", "b", "c"] as const;
  assert.deepEqual(moveCaptureItem(original, 0, 2), ["b", "c", "a"]);
  assert.deepEqual(moveCaptureItem(original, -1, 2), original);
  assert.deepEqual(original, ["a", "b", "c"]);
});

test("quality coach identifies a flat, unfocused frame", () => {
  const width = 800;
  const height = 600;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < pixels.length; index += 4) {
    pixels[index] = 128;
    pixels[index + 1] = 128;
    pixels[index + 2] = 128;
    pixels[index + 3] = 255;
  }
  const quality = assessFrameQuality(pixels, width, height);
  assert.equal(quality.acceptable, false);
  assert.ok(quality.warnings.includes("blur"));
});

test("quality coach accepts a sharp, evenly exposed synthetic page", () => {
  const width = 800;
  const height = 600;
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * 4;
      const value = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 === 0 ? 78 : 202;
      pixels[index] = value;
      pixels[index + 1] = value;
      pixels[index + 2] = value;
      pixels[index + 3] = 255;
    }
  }
  const quality = assessFrameQuality(pixels, width, height);
  assert.equal(quality.acceptable, true, quality.warnings.join(","));
  assert.ok(quality.focus > 8);
  assert.ok(quality.contrast > 18);
});

test("frame difference is stable for equal frames and detects movement", () => {
  const first = new Uint8ClampedArray(400).fill(80);
  const same = new Uint8ClampedArray(first);
  const changed = new Uint8ClampedArray(400).fill(180);
  assert.equal(frameDifference(first, same), 0);
  assert.ok(frameDifference(first, changed) >= 100);
  assert.equal(frameDifference(null, changed), Infinity);
});

test("perceptual hashing finds the same page despite a global brightness change", () => {
  const makePage = (lift: number) => {
    const width = 16;
    const height = 16;
    const pixels = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = (y * width + x) * 4;
        const value = Math.min(255, 45 + lift + x * 5 + (y > 7 ? 35 : 0));
        pixels[index] = value;
        pixels[index + 1] = value;
        pixels[index + 2] = value;
        pixels[index + 3] = 255;
      }
    }
    return perceptualHash(pixels, width, height);
  };
  const first = makePage(0);
  const brighter = makePage(22);
  assert.equal(first.length, 64);
  assert.ok(hashDistance(first, brighter) <= 4);
  assert.equal(hashDistance(first, first), 0);
  assert.equal(hashDistance("", first), Infinity);
});

test("draft keys isolate book formats", () => {
  assert.equal(captureDraftKey("book-1", "SINGLE_PAGE"), "book-1:SINGLE_PAGE");
  assert.notEqual(
    captureDraftKey("book-1", "SINGLE_PAGE"),
    captureDraftKey("book-1", "DOUBLE_SPREAD"),
  );
});
