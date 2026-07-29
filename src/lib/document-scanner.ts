"use client";

import type { CV } from "@techstark/opencv-js";

type CvRuntime = CV & {
  onRuntimeInitialized?: () => void;
};
type CvMat = InstanceType<CV["Mat"]>;

export type DocumentPoint = {
  x: number;
  y: number;
};

export type DocumentCorners = {
  tl: DocumentPoint;
  tr: DocumentPoint;
  br: DocumentPoint;
  bl: DocumentPoint;
};

type ScannerCornerPoints = {
  topLeftCorner?: DocumentPoint;
  topRightCorner?: DocumentPoint;
  bottomRightCorner?: DocumentPoint;
  bottomLeftCorner?: DocumentPoint;
};

type Scanner = {
  findPaperContour: (image: CvMat) => CvMat | null;
  getCornerPoints: (
    contour: CvMat,
    image?: CvMat,
  ) => ScannerCornerPoints;
  extractPaper: (
    image: HTMLCanvasElement,
    width: number,
    height: number,
    corners: {
      topLeftCorner: DocumentPoint;
      topRightCorner: DocumentPoint;
      bottomRightCorner: DocumentPoint;
      bottomLeftCorner: DocumentPoint;
    },
  ) => HTMLCanvasElement | null;
};

type ScannerConstructor = new () => Scanner;

const FALLBACK_CORNERS: DocumentCorners = {
  tl: { x: 0.05, y: 0.05 },
  tr: { x: 0.95, y: 0.05 },
  br: { x: 0.95, y: 0.95 },
  bl: { x: 0.05, y: 0.95 },
};

let scannerPromise: Promise<Scanner> | null = null;

async function loadOpenCv() {
  const runtimeGlobal = globalThis as typeof globalThis & {
    cv?: CvRuntime | Promise<CvRuntime>;
  };
  const existing = runtimeGlobal.cv;
  if (existing) {
    const resolved = existing instanceof Promise ? await existing : existing;
    if (resolved.Mat) return resolved;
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
    script.addEventListener(
      "error",
      () => reject(new Error("Could not load OpenCV")),
      { once: true },
    );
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
}

async function loadScanner() {
  if (scannerPromise) return scannerPromise;
  scannerPromise = (async () => {
    const [runtime, scannerImport] = await Promise.all([
      loadOpenCv(),
      import("jscanify/client"),
    ]);
    (globalThis as unknown as { cv: unknown }).cv = runtime;
    const Constructor =
      (scannerImport as unknown as { default?: ScannerConstructor }).default ??
      (scannerImport as unknown as ScannerConstructor);
    return new Constructor();
  })();
  return scannerPromise;
}

const validPoint = (point: DocumentPoint | undefined) =>
  !!point && Number.isFinite(point.x) && Number.isFinite(point.y);

export async function detectDocumentCorners(
  image: HTMLCanvasElement,
): Promise<{ corners: DocumentCorners; detected: boolean }> {
  const scanner = await loadScanner();
  const runtime = await loadOpenCv();
  const source = runtime.imread(image);
  let contour: CvMat | null = null;
  try {
    contour = scanner.findPaperContour(source);
    if (!contour) return { corners: structuredClone(FALLBACK_CORNERS), detected: false };
    const points = scanner.getCornerPoints(contour, source);
    if (
      !validPoint(points.topLeftCorner) ||
      !validPoint(points.topRightCorner) ||
      !validPoint(points.bottomRightCorner) ||
      !validPoint(points.bottomLeftCorner)
    ) {
      return { corners: structuredClone(FALLBACK_CORNERS), detected: false };
    }
    return {
      detected: true,
      corners: {
        tl: {
          x: points.topLeftCorner!.x / image.width,
          y: points.topLeftCorner!.y / image.height,
        },
        tr: {
          x: points.topRightCorner!.x / image.width,
          y: points.topRightCorner!.y / image.height,
        },
        br: {
          x: points.bottomRightCorner!.x / image.width,
          y: points.bottomRightCorner!.y / image.height,
        },
        bl: {
          x: points.bottomLeftCorner!.x / image.width,
          y: points.bottomLeftCorner!.y / image.height,
        },
      },
    };
  } finally {
    contour?.delete();
    source.delete();
  }
}

const distance = (first: DocumentPoint, second: DocumentPoint) =>
  Math.hypot(second.x - first.x, second.y - first.y);

export async function rectifyDocument(
  image: HTMLCanvasElement,
  corners: DocumentCorners,
  maxDimension = 2400,
) {
  const scanner = await loadScanner();
  const pixelCorners: DocumentCorners = {
    tl: { x: corners.tl.x * image.width, y: corners.tl.y * image.height },
    tr: { x: corners.tr.x * image.width, y: corners.tr.y * image.height },
    br: { x: corners.br.x * image.width, y: corners.br.y * image.height },
    bl: { x: corners.bl.x * image.width, y: corners.bl.y * image.height },
  };
  let width = Math.max(
    1,
    Math.round(
      (distance(pixelCorners.tl, pixelCorners.tr) +
        distance(pixelCorners.bl, pixelCorners.br)) /
        2,
    ),
  );
  let height = Math.max(
    1,
    Math.round(
      (distance(pixelCorners.tl, pixelCorners.bl) +
        distance(pixelCorners.tr, pixelCorners.br)) /
        2,
    ),
  );
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));
  const output = scanner.extractPaper(image, width, height, {
    topLeftCorner: pixelCorners.tl,
    topRightCorner: pixelCorners.tr,
    bottomRightCorner: pixelCorners.br,
    bottomLeftCorner: pixelCorners.bl,
  });
  if (!output) throw new Error("Document perspective correction failed");
  return output;
}
