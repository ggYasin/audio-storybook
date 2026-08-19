"use client";

import { detectDocumentCorners, rectifyDocument } from "./document-scanner";
import { isFullFrame, type DocumentCorners } from "./quad";
import type {
  CapturePageMode,
  CaptureRecipe,
  CaptureWarning,
} from "./capture-studio";
import { captureEnhancementProfile } from "./capture-studio";

export type ProcessedCapture = {
  blob: Blob;
  width: number;
  height: number;
  warnings: CaptureWarning[];
};

type WorkerResult =
  | {
      type: "result";
      id: string;
      buffer: ArrayBuffer;
      mimeType: string;
      width: number;
      height: number;
      warnings: CaptureWarning[];
    }
  | {
      type: "detect-result";
      id: string;
      corners: DocumentCorners;
      detected: boolean;
    }
  | { type: "error"; id: string; message: string };

type Pending = {
  resolve: (result: ProcessedCapture) => void;
  reject: (error: Error) => void;
  abort?: () => void;
};

let worker: Worker | null = null;
const pending = new Map<string, Pending>();
const pendingDetections = new Map<
  string,
  {
    resolve: (result: { corners: DocumentCorners; detected: boolean }) => void;
    reject: (error: Error) => void;
    abort?: () => void;
  }
>();

const makeId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

function getWorker() {
  if (worker) return worker;
  if (typeof Worker === "undefined") return null;
  worker = new Worker("/workers/page-capture.worker.js");
  worker.addEventListener("message", (event: MessageEvent<WorkerResult>) => {
    if (event.data.type === "detect-result") {
      const detection = pendingDetections.get(event.data.id);
      if (!detection) return;
      pendingDetections.delete(event.data.id);
      detection.abort?.();
      detection.resolve({ corners: event.data.corners, detected: event.data.detected });
      return;
    }
    if (event.data.type === "error" && pendingDetections.has(event.data.id)) {
      const detection = pendingDetections.get(event.data.id)!;
      pendingDetections.delete(event.data.id);
      detection.abort?.();
      detection.reject(new Error(event.data.message));
      return;
    }
    const job = pending.get(event.data.id);
    if (!job) return;
    pending.delete(event.data.id);
    job.abort?.();
    if (event.data.type === "error") {
      job.reject(new Error(event.data.message));
      return;
    }
    job.resolve({
      blob: new Blob([event.data.buffer], { type: event.data.mimeType }),
      width: event.data.width,
      height: event.data.height,
      warnings: event.data.warnings,
    });
  });
  worker.addEventListener("error", () => {
    for (const job of pending.values()) job.reject(new Error("پردازشگر تصویر متوقف شد."));
    pending.clear();
    for (const job of pendingDetections.values()) {
      job.reject(new Error("تشخیص صفحه متوقف شد."));
    }
    pendingDetections.clear();
    worker?.terminate();
    worker = null;
  });
  return worker;
}

const canvasToBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("ساخت تصویر ممکن نشد."))),
      "image/jpeg",
      0.9,
    ),
  );

const loadImage = (blob: Blob) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("تصویر باز نشد."));
    };
    image.src = url;
  });

function drawRotated(image: HTMLImageElement, rotation: number, maxDimension = 4096) {
  const quarter = rotation % 180 !== 0;
  const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(
    1,
    Math.round((quarter ? image.naturalHeight : image.naturalWidth) * scale),
  );
  canvas.height = Math.max(
    1,
    Math.round((quarter ? image.naturalWidth : image.naturalHeight) * scale),
  );
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((rotation * Math.PI) / 180);
  context.drawImage(
    image,
    (-image.naturalWidth * scale) / 2,
    (-image.naturalHeight * scale) / 2,
    image.naturalWidth * scale,
    image.naturalHeight * scale,
  );
  return canvas;
}

function centerGutter(source: HTMLCanvasElement, gutter: number) {
  const split = Math.max(2, Math.min(source.width - 2, Math.round(source.width * gutter)));
  const output = document.createElement("canvas");
  output.width = source.width;
  output.height = source.height;
  const context = output.getContext("2d");
  if (!context) return source;
  const half = Math.floor(source.width / 2);
  context.drawImage(source, 0, 0, split, source.height, 0, 0, half, source.height);
  context.drawImage(
    source,
    split,
    0,
    source.width - split,
    source.height,
    half,
    0,
    source.width - half,
    source.height,
  );
  return output;
}

async function mainThreadFallback(
  source: Blob,
  recipe: CaptureRecipe,
  pageMode: CapturePageMode,
): Promise<ProcessedCapture> {
  const image = await loadImage(source);
  const rotated = drawRotated(image, recipe.rotation);
  let canvas = rotated;
  if (!isFullFrame(recipe.corners, 0.002)) {
    try {
      canvas = await rectifyDocument(rotated, recipe.corners, 2560);
    } catch {
      // Keep the unwarped image: a usable original is safer than losing the parent's batch.
    }
  }
  if (pageMode === "DOUBLE_SPREAD") canvas = centerGutter(canvas, recipe.gutter);
  const filtered = document.createElement("canvas");
  filtered.width = canvas.width;
  filtered.height = canvas.height;
  const context = filtered.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  const strength = recipe.intensity;
  context.filter =
    recipe.preset === "bw"
      ? `grayscale(1) contrast(${1 + strength * 0.45}) brightness(${1 + strength * 0.04})`
      : recipe.preset === "clear"
        ? `contrast(${1 + strength * 0.36}) brightness(${1 + strength * 0.05})`
        : recipe.preset === "color"
          ? `contrast(${1 + strength * 0.14}) saturate(${1 + strength * 0.22})`
          : recipe.preset === "auto"
            ? `contrast(${1 + strength * 0.16}) saturate(${1 + strength * 0.06}) brightness(${1 + strength * 0.03})`
            : "none";
  context.drawImage(canvas, 0, 0);
  return {
    blob: await canvasToBlob(filtered),
    width: filtered.width,
    height: filtered.height,
    warnings: [],
  };
}

export async function processCapturedPage(
  source: Blob,
  recipe: CaptureRecipe,
  pageMode: CapturePageMode,
  signal?: AbortSignal,
): Promise<ProcessedCapture> {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const runtime = getWorker();
  if (!runtime) return mainThreadFallback(source, recipe, pageMode);
  const id = makeId();
  try {
    const buffer = await source.arrayBuffer();
    return await new Promise<ProcessedCapture>((resolve, reject) => {
      const onAbort = () => {
        pending.delete(id);
        runtime.postMessage({ type: "cancel", id });
        reject(new DOMException("Aborted", "AbortError"));
      };
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
      pending.set(id, {
        resolve,
        reject,
        abort: signal ? () => signal.removeEventListener("abort", onAbort) : undefined,
      });
      runtime.postMessage(
        {
          type: "process",
          id,
          buffer,
          mimeType: source.type,
          recipe,
          pageMode,
          enhancement: captureEnhancementProfile(recipe.preset, recipe.intensity),
        },
        [buffer],
      );
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return mainThreadFallback(source, recipe, pageMode);
  }
}

/** Page finding stays off the UI thread; the 900px bound keeps batch scans predictable. */
export async function detectCapturedPage(
  source: Blob,
  rotation: CaptureRecipe["rotation"],
  signal?: AbortSignal,
): Promise<{ corners: DocumentCorners; detected: boolean }> {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const runtime = getWorker();
  if (!runtime) {
    const image = await loadImage(source);
    return detectDocumentCorners(drawRotated(image, rotation, 900));
  }
  const id = makeId();
  const buffer = await source.arrayBuffer();
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      pendingDetections.delete(id);
      runtime.postMessage({ type: "cancel", id });
      reject(new DOMException("Aborted", "AbortError"));
    };
    if (signal) signal.addEventListener("abort", onAbort, { once: true });
    pendingDetections.set(id, {
      resolve,
      reject,
      abort: signal ? () => signal.removeEventListener("abort", onAbort) : undefined,
    });
    runtime.postMessage(
      { type: "detect", id, buffer, mimeType: source.type, rotation },
      [buffer],
    );
  });
}

export function disposeCaptureProcessor() {
  worker?.terminate();
  worker = null;
  for (const job of pending.values()) job.reject(new Error("پردازش لغو شد."));
  pending.clear();
  for (const job of pendingDetections.values()) job.reject(new Error("تشخیص لغو شد."));
  pendingDetections.clear();
}
