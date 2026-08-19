import {
  FULL_FRAME_CORNERS,
  cloneCorners,
  type DocumentCorners,
  type DocumentPoint,
} from "./quad";

export type CapturePageMode = "SINGLE_PAGE" | "DOUBLE_SPREAD";
export type CapturePreset = "original" | "auto" | "color" | "clear" | "bw";

export type CaptureWarning =
  | "blur"
  | "dark"
  | "bright"
  | "glare"
  | "low-resolution"
  | "page-not-found"
  | "duplicate";

export type CaptureRecipe = {
  version: 1;
  rotation: 0 | 90 | 180 | 270;
  corners: DocumentCorners;
  gutter: number;
  preset: CapturePreset;
  intensity: number;
};

export type CaptureEnhancementProfile = {
  localContrast: number;
  claheClip: number;
  sharpen: number;
  desaturate: number;
  adaptiveBw: boolean;
};

export type FrameQuality = {
  luminance: number;
  contrast: number;
  focus: number;
  darkRatio: number;
  brightRatio: number;
  warnings: CaptureWarning[];
  acceptable: boolean;
};

export const DEFAULT_CAPTURE_RECIPE: CaptureRecipe = {
  version: 1,
  rotation: 0,
  corners: cloneCorners(FULL_FRAME_CORNERS),
  gutter: 0.5,
  preset: "auto",
  intensity: 0.62,
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

export const clamp01 = (value: number) => clamp(value, 0, 1);

/** Deterministic processing policy shared with the worker message and covered by unit tests. */
export function captureEnhancementProfile(
  preset: CapturePreset,
  intensity: number,
): CaptureEnhancementProfile {
  const strength = clamp01(intensity);
  if (preset === "original" || strength === 0) {
    return { localContrast: 0, claheClip: 1, sharpen: 0, desaturate: 0, adaptiveBw: false };
  }
  const localBase = preset === "clear" || preset === "bw" ? 0.86 : preset === "color" ? 0.4 : 0.64;
  return {
    localContrast: clamp01(localBase * strength),
    claheClip: 1 + (preset === "clear" || preset === "bw" ? 2.2 : 1.35) * strength,
    sharpen: (preset === "clear" ? 0.34 : preset === "bw" ? 0.24 : 0.2) * strength,
    desaturate: preset === "clear" ? 0.58 * strength : 0,
    adaptiveBw: preset === "bw",
  };
}

/**
 * Keep the divider away from the outer crop. A very narrow half becomes unreadable and can also
 * force the renderer to allocate a surprisingly large intermediate bitmap.
 */
export const normalizeGutter = (value: number) => clamp(value, 0.25, 0.75);

const lerpPoint = (first: DocumentPoint, second: DocumentPoint, amount: number) => ({
  x: first.x + (second.x - first.x) * amount,
  y: first.y + (second.y - first.y) * amount,
});

/**
 * The divider belongs to the perspective-corrected page, not to the camera frame. These points
 * project a vertical output divider back onto the photographed quadrilateral for an honest guide.
 */
export function gutterGuide(corners: DocumentCorners, gutter: number) {
  const amount = normalizeGutter(gutter);
  const top = lerpPoint(corners.tl, corners.tr, amount);
  const bottom = lerpPoint(corners.bl, corners.br, amount);
  return {
    top,
    bottom,
    midpoint: lerpPoint(top, bottom, 0.5),
  };
}

/** Convert a pointer in camera-frame coordinates into the rectified page's divider fraction. */
export function gutterRatioFromPoint(
  corners: DocumentCorners,
  point: DocumentPoint,
): number {
  const topMid = lerpPoint(corners.tl, corners.tr, 0.5);
  const bottomMid = lerpPoint(corners.bl, corners.br, 0.5);
  const verticalDenominator = bottomMid.y - topMid.y;
  const row = clamp01(
    Math.abs(verticalDenominator) < 1e-6
      ? 0.5
      : (point.y - topMid.y) / verticalDenominator,
  );
  const left = lerpPoint(corners.tl, corners.bl, row);
  const right = lerpPoint(corners.tr, corners.br, row);
  const edgeX = right.x - left.x;
  const edgeY = right.y - left.y;
  const edgeLengthSquared = edgeX * edgeX + edgeY * edgeY;
  if (edgeLengthSquared < 1e-8) return 0.5;
  const projected =
    ((point.x - left.x) * edgeX + (point.y - left.y) * edgeY) /
    edgeLengthSquared;
  return normalizeGutter(projected);
}

const normalizePoint = (point: { x: number; y: number }) => ({
  x: clamp01(point.x),
  y: clamp01(point.y),
});

export function normalizeCaptureRecipe(
  value?: Partial<CaptureRecipe> | null,
): CaptureRecipe {
  const source = value ?? {};
  const validRotation = [0, 90, 180, 270].includes(source.rotation ?? -1)
    ? (source.rotation as CaptureRecipe["rotation"])
    : 0;
  const preset: CapturePreset = ["original", "auto", "color", "clear", "bw"].includes(
    source.preset ?? "",
  )
    ? (source.preset as CapturePreset)
    : "auto";
  const corners = source.corners ?? FULL_FRAME_CORNERS;
  return {
    version: 1,
    rotation: validRotation,
    corners: {
      tl: normalizePoint(corners.tl ?? FULL_FRAME_CORNERS.tl),
      tr: normalizePoint(corners.tr ?? FULL_FRAME_CORNERS.tr),
      br: normalizePoint(corners.br ?? FULL_FRAME_CORNERS.br),
      bl: normalizePoint(corners.bl ?? FULL_FRAME_CORNERS.bl),
    },
    gutter: normalizeGutter(source.gutter ?? 0.5),
    preset,
    intensity: clamp01(source.intensity ?? DEFAULT_CAPTURE_RECIPE.intensity),
  };
}

/** A retained source needs its original divider; rendition gutter metadata describes the output. */
export function recipeForExistingPage(
  editRecipe: Partial<CaptureRecipe> | null | undefined,
  renditionGutter: number | null | undefined,
): CaptureRecipe {
  return normalizeCaptureRecipe({
    ...(editRecipe ?? {}),
    gutter: editRecipe?.gutter ?? renditionGutter ?? 0.5,
  });
}

export function rotateRecipe(
  recipe: CaptureRecipe,
  direction: -1 | 1,
): CaptureRecipe {
  const next = (recipe.rotation + direction * 90 + 360) % 360;
  return { ...recipe, rotation: next as CaptureRecipe["rotation"] };
}

/** Move an item without mutating the source array. Invalid/no-op moves return the same sequence. */
export function moveCaptureItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (
    from === to ||
    from < 0 ||
    to < 0 ||
    from >= items.length ||
    to >= items.length
  ) {
    return [...items];
  }
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/**
 * A deliberately small, deterministic quality check for live camera coaching. It samples every
 * few pixels, then uses neighbouring-luma variation as a focus proxy. Heavy OpenCV work happens
 * only after the shutter, so this stays cheap on mid-range phones.
 */
export function assessFrameQuality(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): FrameQuality {
  if (width < 2 || height < 2 || rgba.length < width * height * 4) {
    return {
      luminance: 0,
      contrast: 0,
      focus: 0,
      darkRatio: 1,
      brightRatio: 0,
      warnings: ["low-resolution"],
      acceptable: false,
    };
  }

  const stride = Math.max(1, Math.floor(Math.max(width, height) / 180));
  let count = 0;
  let sum = 0;
  let sumSquare = 0;
  let edgeSum = 0;
  let dark = 0;
  let bright = 0;

  const lumaAt = (x: number, y: number) => {
    const index = (y * width + x) * 4;
    return rgba[index] * 0.2126 + rgba[index + 1] * 0.7152 + rgba[index + 2] * 0.0722;
  };

  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const luma = lumaAt(x, y);
      count += 1;
      sum += luma;
      sumSquare += luma * luma;
      if (luma < 38) dark += 1;
      if (luma > 247) bright += 1;
      if (x + stride < width) edgeSum += Math.abs(luma - lumaAt(x + stride, y));
      if (y + stride < height) edgeSum += Math.abs(luma - lumaAt(x, y + stride));
    }
  }

  const luminance = sum / count;
  const contrast = Math.sqrt(Math.max(0, sumSquare / count - luminance * luminance));
  const focus = edgeSum / Math.max(1, count * 2);
  const darkRatio = dark / count;
  const brightRatio = bright / count;
  const warnings: CaptureWarning[] = [];
  if (width * height < 640 * 480) warnings.push("low-resolution");
  if (luminance < 62 || darkRatio > 0.42) warnings.push("dark");
  if (luminance > 226) warnings.push("bright");
  if (brightRatio > 0.12) warnings.push("glare");
  if (focus < 8 || contrast < 18) warnings.push("blur");

  return {
    luminance,
    contrast,
    focus,
    darkRatio,
    brightRatio,
    warnings,
    acceptable: warnings.length === 0,
  };
}

/** Mean absolute RGB difference, used only to decide whether the phone is stable or has moved. */
export function frameDifference(
  first: Uint8ClampedArray | null,
  second: Uint8ClampedArray,
): number {
  if (!first || first.length !== second.length || first.length === 0) return Infinity;
  const step = Math.max(4, Math.floor(first.length / 8_000 / 4) * 4);
  let total = 0;
  let count = 0;
  for (let index = 0; index < first.length; index += step) {
    total += Math.abs(first[index] - second[index]);
    total += Math.abs(first[index + 1] - second[index + 1]);
    total += Math.abs(first[index + 2] - second[index + 2]);
    count += 3;
  }
  return total / Math.max(1, count);
}

/** Tiny average-hash used to warn about accidental duplicate captures without uploading them. */
export function perceptualHash(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): string {
  if (width < 1 || height < 1 || rgba.length < width * height * 4) return "";
  const samples: number[] = [];
  for (let row = 0; row < 8; row += 1) {
    for (let column = 0; column < 8; column += 1) {
      const x = Math.min(width - 1, Math.floor(((column + 0.5) / 8) * width));
      const y = Math.min(height - 1, Math.floor(((row + 0.5) / 8) * height));
      const index = (y * width + x) * 4;
      samples.push(
        rgba[index] * 0.2126 + rgba[index + 1] * 0.7152 + rgba[index + 2] * 0.0722,
      );
    }
  }
  const average = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  return samples.map((value) => (value >= average ? "1" : "0")).join("");
}

export function hashDistance(first: string, second: string): number {
  if (!first || first.length !== second.length) return Infinity;
  let difference = 0;
  for (let index = 0; index < first.length; index += 1) {
    if (first[index] !== second[index]) difference += 1;
  }
  return difference;
}

export const captureWarningLabel = (warning: CaptureWarning) => {
  const labels: Record<CaptureWarning, string> = {
    blur: "تصویر کمی تار است؛ گوشی را ثابت نگه دارید.",
    dark: "نور کم است؛ صفحه را روشن‌تر کنید.",
    bright: "تصویر بیش از حد روشن است.",
    glare: "بازتاب نور روی صفحه دیده می‌شود؛ زاویه را کمی عوض کنید.",
    "low-resolution": "کیفیت تصویر برای نوشته‌های ریز کم است.",
    "page-not-found": "لبه‌های صفحه پیدا نشد؛ گوشه‌ها را دستی تنظیم کنید.",
    duplicate: "این عکس بسیار شبیه یکی از عکس‌های همین نوبت است.",
  };
  return labels[warning];
};

export const capturePresetLabel = (preset: CapturePreset) => {
  const labels: Record<CapturePreset, string> = {
    auto: "خودکار",
    original: "اصلی",
    color: "رنگی",
    clear: "واضح",
    bw: "سیاه‌وسفید",
  };
  return labels[preset];
};
