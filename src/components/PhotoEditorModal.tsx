"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clsx } from "clsx";
import {
  Check,
  Crop as CropIcon,
  Maximize,
  Pencil,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScanLine,
  Sparkles,
  X,
} from "lucide-react";
import { detectDocumentCorners, rectifyDocument } from "@/lib/document-scanner";
import {
  CORNER_NAMES,
  FULL_FRAME_CORNERS,
  cloneCorners,
  cornerList,
  isFullFrame,
  type CornerName,
  type DocumentCorners as PageCorners,
  type DocumentPoint as PagePoint,
} from "@/lib/quad";
import { t } from "@/lib/strings";
import { toFa } from "@/lib/persian";
import { CTAButton, SecondaryButton } from "./ui";

export type AspectRatioMode = "free" | "1:1" | "3:4";

/** Working copy used for display, detection and the preview — full resolution is only touched on save. */
const WORKING_MAX_DIMENSION = 1600;
const THUMBNAIL_MAX_DIMENSION = 420;
const PREVIEW_MAX_DIMENSION = 1400;

/** A finger covers roughly 45px, so the grab area is larger than the dot it moves. */
const HANDLE_HIT_SIZE = 56;
const EDGE_HIT_SIZE = 44;
const LOUPE_SIZE = 116;
const LOUPE_ZOOM = 2.6;
/** Gap between the dragged point and the loupe, so the loupe never sits under the hand. */
const LOUPE_OFFSET = 46;

const EDGES = [
  { name: "top", from: "tl", to: "tr", label: "لبهٔ بالای صفحه" },
  { name: "right", from: "tr", to: "br", label: "لبهٔ راست صفحه" },
  { name: "bottom", from: "br", to: "bl", label: "لبهٔ پایین صفحه" },
  { name: "left", from: "bl", to: "tl", label: "لبهٔ چپ صفحه" },
] as const;

type EdgeName = (typeof EDGES)[number]["name"];
type DragTarget = "move" | CornerName | EdgeName;
type DetectionStatus = "detecting" | "auto" | "none" | "manual";

const CORNER_LABELS: Record<CornerName, string> = {
  tl: "گوشهٔ بالا چپ صفحه",
  tr: "گوشهٔ بالا راست صفحه",
  br: "گوشهٔ پایین راست صفحه",
  bl: "گوشهٔ پایین چپ صفحه",
};

interface PhotoEditorModalProps {
  open: boolean;
  file: File | null;
  initialAspect?: AspectRatioMode;
  queuePosition?: { current: number; total: number };
  onClose: () => void;
  onConfirm: (editedFile: File) => void;
}

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

const rotatedDimensions = (image: HTMLImageElement, rotation: number) => {
  const quarterTurn = rotation % 180 !== 0;
  return {
    width: quarterTurn ? image.height : image.width,
    height: quarterTurn ? image.width : image.height,
  };
};

function drawRotatedImage(
  image: HTMLImageElement,
  rotation: number,
  maxDimension?: number,
) {
  const dimensions = rotatedDimensions(image, rotation);
  const scale = maxDimension
    ? Math.min(1, maxDimension / Math.max(dimensions.width, dimensions.height))
    : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(dimensions.width * scale));
  canvas.height = Math.max(1, Math.round(dimensions.height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not get canvas context");
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate((rotation * Math.PI) / 180);
  context.drawImage(
    image,
    (-image.width * scale) / 2,
    (-image.height * scale) / 2,
    image.width * scale,
    image.height * scale,
  );
  return canvas;
}

function cropCanvasForAspect(source: HTMLCanvasElement, aspect: AspectRatioMode) {
  if (aspect === "free") return source;
  const targetRatio = aspect === "1:1" ? 1 : 3 / 4;
  const sourceRatio = source.width / source.height;
  let sourceX = 0;
  let sourceY = 0;
  let sourceWidth = source.width;
  let sourceHeight = source.height;
  if (sourceRatio > targetRatio) {
    sourceWidth = Math.round(source.height * targetRatio);
    sourceX = Math.round((source.width - sourceWidth) / 2);
  } else {
    sourceHeight = Math.round(source.width / targetRatio);
    sourceY = Math.round((source.height - sourceHeight) / 2);
  }
  const output = document.createElement("canvas");
  output.width = Math.max(1, sourceWidth);
  output.height = Math.max(1, sourceHeight);
  const context = output.getContext("2d");
  if (!context) throw new Error("Could not get output canvas context");
  context.drawImage(
    source,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    0,
    0,
    output.width,
    output.height,
  );
  return output;
}

function fitCanvas(source: HTMLCanvasElement, maxDimension: number) {
  const scale = Math.min(1, maxDimension / Math.max(source.width, source.height));
  if (scale === 1) return source;
  const output = document.createElement("canvas");
  output.width = Math.max(1, Math.round(source.width * scale));
  output.height = Math.max(1, Math.round(source.height * scale));
  const context = output.getContext("2d");
  if (!context) throw new Error("Could not get output canvas context");
  context.drawImage(source, 0, 0, output.width, output.height);
  return output;
}

const canvasToBlob = (canvas: HTMLCanvasElement, type = "image/jpeg", quality = 0.92) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/**
 * Applies the quad exactly as the parent placed it. An untouched full-frame quad skips the warp
 * so an ordinary photo (a cover, a reader's portrait) is never needlessly resampled.
 */
async function applyCorners(
  source: HTMLCanvasElement,
  corners: PageCorners,
  aspect: AspectRatioMode,
  maxDimension: number,
) {
  const rectified = isFullFrame(corners, 0.002)
    ? source
    : await rectifyDocument(source, corners, maxDimension);
  return fitCanvas(cropCanvasForAspect(rectified, aspect), maxDimension);
}

const polygonPoints = (corners: PageCorners) =>
  cornerList(corners)
    .map((point) => `${point.x * 100},${point.y * 100}`)
    .join(" ");

const midpoint = (first: PagePoint, second: PagePoint): PagePoint => ({
  x: (first.x + second.x) / 2,
  y: (first.y + second.y) / 2,
});

export function PhotoEditorModal({
  open,
  file,
  initialAspect = "free",
  queuePosition,
  onClose,
  onConfirm,
}: PhotoEditorModalProps) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [rotation, setRotation] = useState(0);
  const [corners, setCorners] = useState<PageCorners>(cloneCorners(FULL_FRAME_CORNERS));
  const [aspect, setAspect] = useState<AspectRatioMode>(initialAspect);
  const [status, setStatus] = useState<DetectionStatus>("detecting");
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<"edit" | "preview">("edit");

  const [workingCanvas, setWorkingCanvas] = useState<HTMLCanvasElement | null>(null);
  const [workingUrl, setWorkingUrl] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [detectToken, setDetectToken] = useState(0);
  const [dragTarget, setDragTarget] = useState<DragTarget | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });

  const dialogRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const resultUrlRef = useRef<string | null>(null);
  const dragRef = useRef<{
    target: DragTarget;
    startX: number;
    startY: number;
    initial: PageCorners;
  } | null>(null);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  // Load the picked file.
  useEffect(() => {
    if (!open || !file) {
      setImage(null);
      return;
    }
    setRotation(0);
    setAspect(initialAspect);
    setMode("edit");
    setStatus("detecting");
    setCorners(cloneCorners(FULL_FRAME_CORNERS));
    const url = URL.createObjectURL(file);
    const nextImage = new Image();
    nextImage.onload = () => setImage(nextImage);
    nextImage.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file, initialAspect, open]);

  /**
   * One rotated working copy drives the preview, the loupe and detection. Baking the rotation into
   * the bitmap keeps normalized corners mapping 1:1 onto the on-screen box, which is what makes the
   * loupe land on the pixel under the finger.
   */
  useEffect(() => {
    if (!image) {
      setWorkingCanvas(null);
      setWorkingUrl(null);
      return;
    }
    const canvas = drawRotatedImage(image, rotation, WORKING_MAX_DIMENSION);
    setWorkingCanvas(canvas);
    let created: string | null = null;
    let cancelled = false;
    void canvasToBlob(canvas, "image/jpeg", 0.94).then((blob) => {
      if (!blob || cancelled) return;
      created = URL.createObjectURL(blob);
      setWorkingUrl(created);
    });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [image, rotation]);

  useEffect(() => {
    if (!workingCanvas) return;
    let cancelled = false;
    setStatus("detecting");
    void detectDocumentCorners(workingCanvas)
      .then((result) => {
        if (cancelled) return;
        setCorners(cloneCorners(result.corners));
        setStatus(result.detected ? "auto" : "none");
      })
      .catch(() => {
        if (cancelled) return;
        setCorners(cloneCorners(FULL_FRAME_CORNERS));
        setStatus("none");
      });
    return () => {
      cancelled = true;
    };
  }, [workingCanvas, detectToken]);

  // The rectified result, refreshed as the quad moves — the preview the parent aims with.
  useEffect(() => {
    if (!workingCanvas || dragTarget) return;
    let cancelled = false;
    const timer = window.setTimeout(
      () => {
        void applyCorners(
          workingCanvas,
          corners,
          aspect,
          mode === "preview" ? PREVIEW_MAX_DIMENSION : THUMBNAIL_MAX_DIMENSION,
        )
          .then((canvas) => canvasToBlob(canvas))
          .then((blob) => {
            if (!blob || cancelled) return;
            if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
            const next = URL.createObjectURL(blob);
            resultUrlRef.current = next;
            setResultUrl(next);
          })
          .catch(() => undefined);
      },
      mode === "preview" ? 40 : 280,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [workingCanvas, corners, aspect, mode, dragTarget]);

  useEffect(
    () => () => {
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => {
      dialogRef.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    });
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [workingUrl, mode]);

  const rotate = (delta: number) => {
    if (!image) return;
    setRotation((current) => (current + delta + 360) % 360);
  };

  const reset = () => {
    if (!image) return;
    setRotation(0);
    setAspect(initialAspect);
    setDetectToken((token) => token + 1);
  };

  const selectWholePhoto = () => {
    setCorners(cloneCorners(FULL_FRAME_CORNERS));
    setStatus("manual");
  };

  const startDrag = useCallback(
    (event: React.PointerEvent, target: DragTarget) => {
      event.preventDefault();
      event.stopPropagation();
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Capture is an enhancement; the container's own move handler still tracks the drag.
      }
      dragRef.current = {
        target,
        startX: event.clientX,
        startY: event.clientY,
        initial: cloneCorners(corners),
      };
      setDragTarget(target);
      setStatus("manual");
    },
    [corners],
  );

  /**
   * Corners move freely inside the photo. The old build clamped each corner against its
   * neighbours, which made handles stick just where a page corner usually sits — near the edge.
   */
  const moveDrag = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    const bounds = containerRef.current?.getBoundingClientRect();
    if (!drag || !bounds?.width || !bounds.height) return;
    const dx = (event.clientX - drag.startX) / bounds.width;
    const dy = (event.clientY - drag.startY) / bounds.height;
    const next = cloneCorners(drag.initial);

    if (drag.target === "move") {
      const points = cornerList(drag.initial);
      const safeDx = Math.max(
        -Math.min(...points.map((point) => point.x)),
        Math.min(1 - Math.max(...points.map((point) => point.x)), dx),
      );
      const safeDy = Math.max(
        -Math.min(...points.map((point) => point.y)),
        Math.min(1 - Math.max(...points.map((point) => point.y)), dy),
      );
      for (const name of CORNER_NAMES) {
        next[name].x += safeDx;
        next[name].y += safeDy;
      }
    } else {
      const edge = EDGES.find((candidate) => candidate.name === drag.target);
      const moving: CornerName[] = edge
        ? [edge.from, edge.to]
        : [drag.target as CornerName];
      // An edge drag keeps its two corners together, so a whole side can be nudged at once.
      const limitedDx = moving.reduce(
        (value, name) =>
          Math.max(-drag.initial[name].x, Math.min(1 - drag.initial[name].x, value)),
        dx,
      );
      const limitedDy = moving.reduce(
        (value, name) =>
          Math.max(-drag.initial[name].y, Math.min(1 - drag.initial[name].y, value)),
        dy,
      );
      for (const name of moving) {
        next[name] = {
          x: clamp01(drag.initial[name].x + limitedDx),
          y: clamp01(drag.initial[name].y + limitedDy),
        };
      }
    }
    setCorners(next);
  };

  const stopDrag = () => {
    dragRef.current = null;
    setDragTarget(null);
  };

  const save = async () => {
    if (!image || !file) return;
    setSaving(true);
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    try {
      const rotated = drawRotatedImage(image, rotation);
      const rectified = isFullFrame(corners, 0.002)
        ? rotated
        : await rectifyDocument(rotated, corners);
      const output = cropCanvasForAspect(rectified, aspect);
      const mimeType = file.type || "image/jpeg";
      const blob = await canvasToBlob(output, mimeType, 0.92);
      if (blob) {
        onConfirm(new File([blob], file.name, { type: mimeType, lastModified: Date.now() }));
      }
    } catch (error) {
      console.error("Failed to edit photo", error);
    } finally {
      setSaving(false);
    }
  };

  /** The point the loupe magnifies: the corner itself, or the midpoint of a dragged edge. */
  const loupePoint = useMemo<PagePoint | null>(() => {
    if (!dragTarget || dragTarget === "move") return null;
    const edge = EDGES.find((candidate) => candidate.name === dragTarget);
    if (edge) return midpoint(corners[edge.from], corners[edge.to]);
    return corners[dragTarget as CornerName];
  }, [corners, dragTarget]);

  const loupeBox = useMemo(() => {
    if (!loupePoint || !box.width || !box.height) return null;
    const radius = LOUPE_SIZE / 2;
    const pointX = loupePoint.x * box.width;
    const pointY = loupePoint.y * box.height;
    let centerY = pointY - (radius + LOUPE_OFFSET);
    if (centerY - radius < 0) centerY = pointY + (radius + LOUPE_OFFSET);
    const clampAxis = (value: number, extent: number) =>
      Math.min(extent - radius, Math.max(radius, value));
    return {
      left: clampAxis(pointX, box.width) - radius,
      top: clampAxis(centerY, box.height) - radius,
    };
  }, [box.height, box.width, loupePoint]);

  if (!open || !file || !image) return null;

  const dimensions = rotatedDimensions(image, rotation);
  const previewRatio = dimensions.width / dimensions.height;
  const statusLabel =
    status === "detecting"
      ? t.detectingPage
      : status === "auto"
        ? t.pageDetected
        : status === "manual"
          ? t.cornersAdjusted
          : t.pageNotDetected;

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-50 flex flex-col overscroll-none bg-black/90 text-white backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label={t.editPhoto}
    >
      <header className="flex min-h-14 shrink-0 items-center justify-between border-b border-white/10 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4">
        <button
          type="button"
          onClick={onClose}
          className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 transition active:scale-95"
          aria-label={t.cancel}
        >
          <X className="h-5 w-5" />
        </button>
        <div className="flex min-w-0 items-center gap-2 text-[16px] font-extrabold">
          <CropIcon className="h-5 w-5 shrink-0 text-accent-2" />
          <span className="truncate">
            {t.editPhoto}
            {queuePosition ? (
              <span className="fa-num mr-1 text-[12px] font-medium text-white/65">
                ({toFa(queuePosition.current)} / {toFa(queuePosition.total)})
              </span>
            ) : null}
          </span>
        </div>
        <button
          type="button"
          onClick={reset}
          className="flex h-12 items-center gap-1.5 rounded-full bg-white/10 px-3 text-[13px] font-bold transition active:scale-95"
        >
          <RefreshCw className="h-4 w-4" />
          <span>{t.resetEdit}</span>
        </button>
      </header>

      <main className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-7 py-9 select-none [container-type:size] sm:px-14 sm:py-10">
        {mode === "preview" ? (
          resultUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={resultUrl}
              alt={t.previewResult}
              className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
            />
          ) : (
            <RefreshCw className="h-8 w-8 animate-spin text-white/70" />
          )
        ) : (
          <div
            ref={containerRef}
            className="relative shrink-0 touch-none select-none overflow-visible shadow-2xl"
            style={{
              aspectRatio: `${dimensions.width} / ${dimensions.height}`,
              width: `min(100%, calc(100cqh * ${previewRatio}))`,
              maxWidth: "100%",
              maxHeight: "100%",
              touchAction: "none",
            }}
            onPointerMove={moveDrag}
            onPointerUp={stopDrag}
            onPointerCancel={stopDrag}
            onContextMenu={(event) => event.preventDefault()}
          >
            {workingUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={workingUrl}
                alt="Photo preview"
                className="pointer-events-none absolute inset-0 h-full w-full object-fill"
                draggable={false}
              />
            ) : null}

            <div
              className="pointer-events-none absolute inset-0 bg-black/58"
              style={{
                clipPath: `polygon(
                  0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%,
                  ${corners.tl.x * 100}% ${corners.tl.y * 100}%,
                  ${corners.bl.x * 100}% ${corners.bl.y * 100}%,
                  ${corners.br.x * 100}% ${corners.br.y * 100}%,
                  ${corners.tr.x * 100}% ${corners.tr.y * 100}%,
                  ${corners.tl.x * 100}% ${corners.tl.y * 100}%
                )`,
              }}
            />

            <svg
              className="absolute inset-0 h-full w-full overflow-visible"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <polygon
                points={polygonPoints(corners)}
                fill="transparent"
                stroke="white"
                strokeWidth="0.8"
                vectorEffect="non-scaling-stroke"
                className="cursor-move"
                pointerEvents="all"
                onPointerDown={(event) => startDrag(event, "move")}
              />
            </svg>

            {EDGES.map(({ name, from, to, label }) => {
              const point = midpoint(corners[from], corners[to]);
              const horizontal = name === "top" || name === "bottom";
              return (
                <button
                  key={name}
                  type="button"
                  aria-label={label}
                  className="absolute z-10 grid -translate-x-1/2 -translate-y-1/2 touch-none select-none place-items-center"
                  style={{
                    left: `${point.x * 100}%`,
                    top: `${point.y * 100}%`,
                    width: EDGE_HIT_SIZE,
                    height: EDGE_HIT_SIZE,
                  }}
                  onPointerDown={(event) => startDrag(event, name)}
                  onContextMenu={(event) => event.preventDefault()}
                >
                  <span
                    className={clsx(
                      "rounded-full bg-white/90 shadow-[0_2px_8px_rgba(0,0,0,.6)] transition",
                      horizontal ? "h-1.5 w-7" : "h-7 w-1.5",
                      dragTarget === name && "bg-accent-2",
                    )}
                  />
                </button>
              );
            })}

            {CORNER_NAMES.map((name) => {
              const point = corners[name];
              return (
                <button
                  key={name}
                  type="button"
                  aria-label={CORNER_LABELS[name]}
                  className="absolute z-10 grid -translate-x-1/2 -translate-y-1/2 touch-none select-none place-items-center"
                  style={{
                    left: `${point.x * 100}%`,
                    top: `${point.y * 100}%`,
                    width: HANDLE_HIT_SIZE,
                    height: HANDLE_HIT_SIZE,
                  }}
                  onPointerDown={(event) => startDrag(event, name)}
                  onContextMenu={(event) => event.preventDefault()}
                >
                  <span
                    className={clsx(
                      "rounded-full border-[3px] bg-white shadow-[0_2px_10px_rgba(0,0,0,.6)] transition-all",
                      dragTarget === name
                        ? "h-7 w-7 border-accent-2"
                        : "h-6 w-6 border-black/50",
                    )}
                  />
                </button>
              );
            })}

            {loupeBox && workingUrl ? (
              <div
                className="pointer-events-none absolute z-20 overflow-hidden rounded-full border-2 border-white/85 bg-black shadow-[0_6px_24px_rgba(0,0,0,.7)]"
                style={{
                  left: loupeBox.left,
                  top: loupeBox.top,
                  width: LOUPE_SIZE,
                  height: LOUPE_SIZE,
                  backgroundImage: `url(${workingUrl})`,
                  backgroundRepeat: "no-repeat",
                  backgroundSize: `${box.width * LOUPE_ZOOM}px ${box.height * LOUPE_ZOOM}px`,
                  backgroundPosition: `${
                    LOUPE_SIZE / 2 - (loupePoint?.x ?? 0) * box.width * LOUPE_ZOOM
                  }px ${LOUPE_SIZE / 2 - (loupePoint?.y ?? 0) * box.height * LOUPE_ZOOM}px`,
                }}
                aria-hidden="true"
              >
                <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-accent-2/80" />
                <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-accent-2/80" />
                <span className="absolute left-1/2 top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border border-accent-2" />
              </div>
            ) : null}
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-3 top-1.5 flex justify-center">
          <span className="flex items-center gap-1.5 rounded-full bg-black/65 px-3 py-1.5 text-[11px] font-bold text-white/90 backdrop-blur">
            {status === "detecting" ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-accent-2" />
            )}
            {mode === "preview" ? t.previewHint : statusLabel}
          </span>
        </div>

        {mode === "edit" && resultUrl ? (
          <button
            type="button"
            onClick={() => setMode("preview")}
            className="absolute bottom-6 start-2 z-10 w-16 overflow-hidden rounded-lg border border-white/30 bg-black/60 shadow-xl transition active:scale-95"
            aria-label={t.previewResult}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={resultUrl} alt={t.previewResult} className="h-full w-full object-contain" />
            <span className="flex items-center justify-center gap-1 bg-black/70 py-0.5 text-[9px] font-bold">
              <Maximize className="h-2.5 w-2.5" />
              {t.previewResult}
            </span>
          </button>
        ) : null}

        {mode === "edit" ? (
          <p className="pointer-events-none absolute inset-x-3 bottom-1 text-center text-[11px] font-medium text-white/75">
            {t.cornerHint}
          </p>
        ) : null}
      </main>

      <div className="flex shrink-0 flex-col gap-2 border-t border-white/10 bg-black/55 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md sm:gap-3 sm:p-4">
        {mode === "edit" ? (
          <>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => rotate(-90)}
                className="flex min-h-11 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-[12px] font-bold transition active:scale-95"
                title={t.rotateCounterClockwise}
              >
                <RotateCcw className="h-4 w-4" />
                <span>90° −</span>
              </button>
              <button
                type="button"
                onClick={() => setDetectToken((token) => token + 1)}
                disabled={status === "detecting"}
                className="flex min-h-11 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-[12px] font-bold transition active:scale-95 disabled:opacity-55"
              >
                <ScanLine className="h-4 w-4 text-accent-2" />
                <span>{t.detectPage}</span>
              </button>
              <button
                type="button"
                onClick={() => rotate(90)}
                className="flex min-h-11 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-[12px] font-bold transition active:scale-95"
                title={t.rotateClockwise}
              >
                <RotateCw className="h-4 w-4" />
                <span>+ 90°</span>
              </button>
            </div>

            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={selectWholePhoto}
                className="min-h-11 rounded-pill bg-white/10 px-3.5 text-[12px] font-bold text-white/80 transition active:scale-95"
              >
                {t.wholePhoto}
              </button>
              {(
                [
                  ["free", t.aspectFree],
                  ["1:1", t.aspectSquare],
                  ["3:4", t.aspectBook],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAspect(value)}
                  aria-pressed={aspect === value}
                  className={clsx(
                    "min-h-11 rounded-pill px-3.5 text-[12px] font-bold transition",
                    aspect === value
                      ? "bg-accent-2 text-white shadow-cta"
                      : "bg-white/10 text-white/80",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        ) : null}

        <div className="grid grid-cols-2 gap-2 sm:mt-1 sm:gap-3">
          {mode === "edit" ? (
            <SecondaryButton
              onClick={() => setMode("preview")}
              className="border-white/20 bg-white/10 text-white hover:bg-white/20"
            >
              <Maximize className="h-5 w-5" />
              {t.previewResult}
            </SecondaryButton>
          ) : (
            <SecondaryButton
              onClick={() => setMode("edit")}
              className="border-white/20 bg-white/10 text-white hover:bg-white/20"
            >
              <Pencil className="h-5 w-5" />
              {t.editCorners}
            </SecondaryButton>
          )}
          <CTAButton onClick={save} loading={saving}>
            <Check className="h-5 w-5" />
            {t.applyEdit}
          </CTAButton>
        </div>
      </div>
    </div>
  );
}
