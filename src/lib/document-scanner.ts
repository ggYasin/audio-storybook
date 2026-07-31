"use client";

/**
 * Page detection and perspective correction, built directly on OpenCV.js.
 *
 * The geometry lives in `@/lib/quad`; this file is only the OpenCV plumbing — turning a canvas
 * into candidate quadrilaterals, and warping the chosen one flat. OpenCV ships as a vendored
 * `/vendor/opencv.js` (no CDN, so the app still works from Iran and offline).
 */

import type { CV } from "@techstark/opencv-js";
import {
  FULL_FRAME_CORNERS,
  cloneCorners,
  cornerList,
  isImageFrame,
  normalizeCorners,
  orderCorners,
  rectifiedSize,
  rotatedRectCorners,
  scaleCorners,
  scoreQuad,
  type DocumentCorners,
  type DocumentPoint,
} from "@/lib/quad";

export type { DocumentCorners, DocumentPoint } from "@/lib/quad";

type CvRuntime = CV & {
  onRuntimeInitialized?: () => void;
};
type CvMat = InstanceType<CV["Mat"]>;

/**
 * Detection resolution. The previous 360px thumbnail destroyed exactly the edges the detector
 * needs; 900px keeps thin page borders while staying cheap enough for a mid-range phone.
 */
const DETECT_MAX_DIMENSION = 900;

let runtimePromise: Promise<CvRuntime> | null = null;

async function loadOpenCv(): Promise<CvRuntime> {
  if (runtimePromise) return runtimePromise;
  runtimePromise = (async () => {
    const runtimeGlobal = globalThis as typeof globalThis & {
      cv?: CvRuntime | Promise<CvRuntime>;
    };
    const existing = runtimeGlobal.cv;
    if (existing) {
      const resolved = existing instanceof Promise ? await existing : existing;
      if (resolved?.Mat) return resolved;
    }

    const runtime = await new Promise<CvRuntime>((resolve, reject) => {
      const previous = document.querySelector<HTMLScriptElement>(
        'script[data-opencv-runtime="true"]',
      );
      const script = previous ?? document.createElement("script");
      const finish = async () => {
        try {
          const candidate = runtimeGlobal.cv;
          const resolved = candidate instanceof Promise ? await candidate : candidate;
          if (!resolved) throw new Error("OpenCV did not initialize");
          if (resolved.Mat) {
            resolve(resolved);
            return;
          }
          resolved.onRuntimeInitialized = () => resolve(resolved);
        } catch (error) {
          reject(error);
        }
      };
      script.addEventListener("load", () => void finish(), { once: true });
      script.addEventListener("error", () => reject(new Error("Could not load OpenCV")), {
        once: true,
      });
      if (!previous) {
        script.src = "/vendor/opencv.js";
        script.async = true;
        script.dataset.opencvRuntime = "true";
        document.head.appendChild(script);
      } else {
        void finish();
      }
    });
    (globalThis as unknown as { cv: unknown }).cv = runtime;
    return runtime;
  })();
  try {
    return await runtimePromise;
  } catch (error) {
    // Let a later attempt retry rather than caching the failure forever.
    runtimePromise = null;
    throw error;
  }
}

/** Every Mat must be released by hand: the WASM heap does not shrink on garbage collection. */
class MatPool {
  private readonly mats: { delete: () => void }[] = [];

  track<T extends { delete: () => void }>(mat: T): T {
    this.mats.push(mat);
    return mat;
  }

  release() {
    for (const mat of this.mats.reverse()) {
      try {
        mat.delete();
      } catch {
        // Already released — nothing to do.
      }
    }
    this.mats.length = 0;
  }
}

function downscale(source: HTMLCanvasElement, maxDimension: number) {
  const scale = Math.min(1, maxDimension / Math.max(source.width, source.height));
  if (scale === 1) return source;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not get canvas context");
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Binary edge maps to search, cheapest and most reliable first.
 *
 * A single threshold cannot cover both a white page on a dark table and a dark page on a light
 * one, so each variant is tried and the best-scoring quad across all of them wins.
 */
function buildEdgeVariants(cv: CvRuntime, gray: CvMat, pool: MatPool): CvMat[] {
  const variants: CvMat[] = [];

  const blurred = pool.track(new cv.Mat());
  cv.GaussianBlur(gray, blurred, new cv.Size(5, 5), 0, 0, cv.BORDER_DEFAULT);

  // Otsu's threshold is a free, image-adaptive estimate of "what counts as a strong edge here".
  const otsuMask = pool.track(new cv.Mat());
  const otsu = cv.threshold(blurred, otsuMask, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU);
  const closeKernel = pool.track(
    cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5)),
  );

  const adaptiveCanny = pool.track(new cv.Mat());
  cv.Canny(blurred, adaptiveCanny, otsu * 0.5, otsu);
  cv.morphologyEx(adaptiveCanny, adaptiveCanny, cv.MORPH_CLOSE, closeKernel);
  variants.push(adaptiveCanny);

  // A deliberately low threshold, for pages that barely contrast with the surface under them.
  const sensitiveCanny = pool.track(new cv.Mat());
  cv.Canny(blurred, sensitiveCanny, 25, 80);
  cv.morphologyEx(sensitiveCanny, sensitiveCanny, cv.MORPH_CLOSE, closeKernel);
  variants.push(sensitiveCanny);

  // Region-based rather than edge-based: survives soft focus and uneven lighting.
  const adaptive = pool.track(new cv.Mat());
  cv.adaptiveThreshold(
    blurred,
    adaptive,
    255,
    cv.ADAPTIVE_THRESH_GAUSSIAN_C,
    cv.THRESH_BINARY,
    31,
    10,
  );
  const openKernel = pool.track(
    cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3)),
  );
  cv.morphologyEx(adaptive, adaptive, cv.MORPH_OPEN, openKernel);
  variants.push(adaptive);

  return variants;
}

function contourPoints(contour: CvMat): DocumentPoint[] {
  const data = contour.data32S;
  const points: DocumentPoint[] = [];
  for (let index = 0; index < data.length; index += 2) {
    points.push({ x: data[index], y: data[index + 1] });
  }
  return points;
}

type Candidate = { corners: DocumentCorners; score: number };

/** Best 4-point fit for one contour, sweeping `approxPolyDP` tolerance from tight to loose. */
function bestQuadForContour(
  cv: CvRuntime,
  contour: CvMat,
  width: number,
  height: number,
  pool: MatPool,
): Candidate | null {
  const perimeter = cv.arcLength(contour, true);
  if (perimeter <= 0) return null;
  let best: Candidate | null = null;

  const consider = (corners: DocumentCorners, weight: number) => {
    if (isImageFrame(corners, width, height)) return;
    const score = scoreQuad(corners, width, height) * weight;
    if (score > 0 && (!best || score > best.score)) best = { corners, score };
  };

  for (const epsilon of [0.02, 0.03, 0.045, 0.06, 0.012]) {
    const approx = pool.track(new cv.Mat());
    cv.approxPolyDP(contour, approx, epsilon * perimeter, true);
    if (approx.rows === 4 && cv.isContourConvex(approx)) {
      consider(orderCorners(contourPoints(approx)), 1);
    }
  }
  if (best) return best;

  // No clean quad: fall back to the contour's minimum-area rectangle, which still recovers the
  // page's tilt when a shadow or a gutter breaks one of its edges. Scored down so a genuine quad
  // from any other variant always wins.
  const rect = cv.minAreaRect(contour);
  consider(
    orderCorners(
      rotatedRectCorners({
        center: { x: rect.center.x, y: rect.center.y },
        size: { width: rect.size.width, height: rect.size.height },
        angle: rect.angle,
      }),
    ),
    0.8,
  );
  return best;
}

/**
 * Finds the page in `image`, returning normalized corners.
 *
 * `detected` is false when nothing convincing was found; the corners are then the full frame, so
 * the editor opens on an untouched photo rather than an arbitrary inset the parent has to undo.
 */
export async function detectDocumentCorners(
  image: HTMLCanvasElement,
): Promise<{ corners: DocumentCorners; detected: boolean }> {
  const undetected = () => ({ corners: cloneCorners(FULL_FRAME_CORNERS), detected: false });
  let cv: CvRuntime;
  try {
    cv = await loadOpenCv();
  } catch {
    return undetected();
  }

  const working = downscale(image, DETECT_MAX_DIMENSION);
  const pool = new MatPool();
  try {
    const source = pool.track(cv.imread(working));
    const gray = pool.track(new cv.Mat());
    cv.cvtColor(source, gray, cv.COLOR_RGBA2GRAY);

    let best: Candidate | null = null;
    for (const variant of buildEdgeVariants(cv, gray, pool)) {
      const contours = pool.track(new cv.MatVector());
      const hierarchy = pool.track(new cv.Mat());
      cv.findContours(
        variant,
        contours,
        hierarchy,
        cv.RETR_LIST,
        cv.CHAIN_APPROX_SIMPLE,
      );

      // Only the largest few contours can plausibly be the page; ranking first keeps the
      // polygon sweep off the thousands of specks a Canny map produces.
      const ranked: { index: number; area: number }[] = [];
      for (let index = 0; index < contours.size(); index += 1) {
        ranked.push({ index, area: cv.contourArea(contours.get(index)) });
      }
      ranked.sort((first, second) => second.area - first.area);

      for (const { index } of ranked.slice(0, 6)) {
        const candidate = bestQuadForContour(
          cv,
          contours.get(index),
          working.width,
          working.height,
          pool,
        );
        if (candidate && (!best || candidate.score > best.score)) best = candidate;
      }
    }

    if (!best) return undetected();
    return {
      corners: normalizeCorners(best.corners, working.width, working.height),
      detected: true,
    };
  } catch (error) {
    console.error("Page detection failed", error);
    return undetected();
  } finally {
    pool.release();
  }
}

/**
 * Warps the quad flat, undoing both the crop and the perspective tilt in one resample.
 */
export async function rectifyDocument(
  image: HTMLCanvasElement,
  corners: DocumentCorners,
  maxDimension = 2400,
): Promise<HTMLCanvasElement> {
  const cv = await loadOpenCv();
  const pixelCorners = scaleCorners(corners, image.width, image.height);
  const { width, height } = rectifiedSize(pixelCorners, maxDimension);
  const pool = new MatPool();
  try {
    const source = pool.track(cv.imread(image));
    const destination = pool.track(new cv.Mat());
    const from = pool.track(
      cv.matFromArray(
        4,
        1,
        cv.CV_32FC2,
        cornerList(pixelCorners).flatMap((point) => [point.x, point.y]),
      ),
    );
    const to = pool.track(
      cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, width, 0, width, height, 0, height]),
    );
    const transform = pool.track(cv.getPerspectiveTransform(from, to));
    cv.warpPerspective(
      source,
      destination,
      transform,
      new cv.Size(width, height),
      cv.INTER_LINEAR,
      cv.BORDER_REPLICATE,
      new cv.Scalar(),
    );
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    cv.imshow(canvas, destination);
    return canvas;
  } finally {
    pool.release();
  }
}

/** Warms the OpenCV runtime so the first photo does not wait on a 13MB script. */
export function preloadDocumentScanner() {
  void loadOpenCv().catch(() => undefined);
}
