"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Crop as CropIcon,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScanLine,
  Sparkles,
  X,
} from "lucide-react";
import {
  detectDocumentCorners,
  rectifyDocument,
  type DocumentCorners as PageCorners,
  type DocumentPoint as PageCorner,
} from "@/lib/document-scanner";
import { t } from "@/lib/strings";
import { toFa } from "@/lib/persian";
import { CTAButton, SecondaryButton } from "./ui";

export type AspectRatioMode = "free" | "1:1" | "3:4";
type CornerName = keyof PageCorners;

interface PhotoEditorModalProps {
  open: boolean;
  file: File | null;
  initialAspect?: AspectRatioMode;
  queuePosition?: { current: number; total: number };
  onClose: () => void;
  onConfirm: (editedFile: File) => void;
}

const INSET_CORNERS: PageCorners = {
  tl: { x: 0.05, y: 0.05 },
  tr: { x: 0.95, y: 0.05 },
  br: { x: 0.95, y: 0.95 },
  bl: { x: 0.05, y: 0.95 },
};

const cloneCorners = (corners: PageCorners): PageCorners => ({
  tl: { ...corners.tl },
  tr: { ...corners.tr },
  br: { ...corners.br },
  bl: { ...corners.bl },
});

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

async function detectFromImage(image: HTMLImageElement, rotation: number) {
  const canvas = drawRotatedImage(image, rotation, 360);
  const result = await detectDocumentCorners(canvas);
  return {
    corners: result.corners,
    confidence: result.detected ? 1 : 0,
  };
}

function cropCanvasForAspect(
  source: HTMLCanvasElement,
  aspect: AspectRatioMode,
) {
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

function polygonPoints(corners: PageCorners) {
  return `${corners.tl.x * 100},${corners.tl.y * 100} ${
    corners.tr.x * 100
  },${corners.tr.y * 100} ${corners.br.x * 100},${corners.br.y * 100} ${
    corners.bl.x * 100
  },${corners.bl.y * 100}`;
}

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
  const [corners, setCorners] = useState<PageCorners>(cloneCorners(INSET_CORNERS));
  const [aspect, setAspect] = useState<AspectRatioMode>(initialAspect);
  const [confidence, setConfidence] = useState(0);
  const [detecting, setDetecting] = useState(false);
  const [saving, setSaving] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const dragRef = useRef<{
    type: "move" | CornerName;
    startX: number;
    startY: number;
    initial: PageCorners;
  } | null>(null);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  const runDetection = useCallback(
    (targetImage: HTMLImageElement, targetRotation: number) => {
      setDetecting(true);
      window.requestAnimationFrame(() => {
        void detectFromImage(targetImage, targetRotation)
          .then((result) => {
            setCorners(cloneCorners(result.corners));
            setConfidence(result.confidence);
          })
          .catch(() => {
            setCorners(cloneCorners(INSET_CORNERS));
            setConfidence(0);
          })
          .finally(() => setDetecting(false));
      });
    },
    [],
  );

  useEffect(() => {
    if (!open || !file) {
      setImage(null);
      setRotation(0);
      setCorners(cloneCorners(INSET_CORNERS));
      setAspect(initialAspect);
      setConfidence(0);
      return;
    }
    const url = URL.createObjectURL(file);
    const nextImage = new Image();
    nextImage.onload = () => {
      setImage(nextImage);
      setRotation(0);
      setAspect(initialAspect);
      runDetection(nextImage, 0);
    };
    nextImage.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file, initialAspect, open, runDetection]);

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

  const rotate = (delta: number) => {
    if (!image) return;
    const nextRotation = (rotation + delta + 360) % 360;
    setRotation(nextRotation);
    runDetection(image, nextRotation);
  };

  const reset = () => {
    if (!image) return;
    setRotation(0);
    setAspect(initialAspect);
    runDetection(image, 0);
  };

  const startDrag = (
    event: React.PointerEvent,
    type: "move" | CornerName,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      type,
      startX: event.clientX,
      startY: event.clientY,
      initial: cloneCorners(corners),
    };
    setConfidence(-1);
  };

  const moveDrag = (event: React.PointerEvent) => {
    if (!dragRef.current || !containerRef.current) return;
    const bounds = containerRef.current.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const dx = (event.clientX - dragRef.current.startX) / bounds.width;
    const dy = (event.clientY - dragRef.current.startY) / bounds.height;
    const next = cloneCorners(dragRef.current.initial);
    if (dragRef.current.type === "move") {
      const values = Object.values(dragRef.current.initial);
      const minX = Math.min(...values.map((point) => point.x));
      const maxX = Math.max(...values.map((point) => point.x));
      const minY = Math.min(...values.map((point) => point.y));
      const maxY = Math.max(...values.map((point) => point.y));
      const safeDx = Math.max(-minX, Math.min(1 - maxX, dx));
      const safeDy = Math.max(-minY, Math.min(1 - maxY, dy));
      for (const name of Object.keys(next) as CornerName[]) {
        next[name].x += safeDx;
        next[name].y += safeDy;
      }
    } else {
      const name = dragRef.current.type;
      const margin = 0.035;
      const horizontalLimit =
        name === "tl" || name === "bl"
          ? Math.min(next.tr.x, next.br.x) - margin
          : Math.max(next.tl.x, next.bl.x) + margin;
      const verticalLimit =
        name === "tl" || name === "tr"
          ? Math.min(next.bl.y, next.br.y) - margin
          : Math.max(next.tl.y, next.tr.y) + margin;
      next[name] = {
        x:
          name === "tl" || name === "bl"
            ? Math.max(0, Math.min(horizontalLimit, next[name].x + dx))
            : Math.min(1, Math.max(horizontalLimit, next[name].x + dx)),
        y:
          name === "tl" || name === "tr"
            ? Math.max(0, Math.min(verticalLimit, next[name].y + dy))
            : Math.min(1, Math.max(verticalLimit, next[name].y + dy)),
      };
    }
    setCorners(next);
  };

  const stopDrag = () => {
    dragRef.current = null;
  };

  const save = async () => {
    if (!image || !file) return;
    setSaving(true);
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    try {
      const rotated = drawRotatedImage(image, rotation);
      // A non-document photo (for example, an illustrated cover) has no reliable
      // quadrilateral. Preserve its normal crop rather than making saving depend on
      // perspective extraction. Detected pages still use the full correction path.
      const perspectiveCanvas =
        confidence > 0 ? await rectifyDocument(rotated, corners) : rotated;
      const output = cropCanvasForAspect(perspectiveCanvas, aspect);
      const mimeType = file.type || "image/jpeg";
      output.toBlob(
        (blob) => {
          if (blob) {
            onConfirm(
              new File([blob], file.name, {
                type: mimeType,
                lastModified: Date.now(),
              }),
            );
          }
          setSaving(false);
        },
        mimeType,
        0.92,
      );
    } catch (error) {
      console.error("Failed to edit photo", error);
      setSaving(false);
    }
  };

  if (!open || !file || !image) return null;

  const dimensions = rotatedDimensions(image, rotation);
  const previewRatio = dimensions.width / dimensions.height;
  const status =
    confidence < 0
      ? "کادر دستی"
      : confidence === 0
        ? "کادر پیشنهادی — گوشه‌ها را بررسی کنید"
        : "صفحه به‌طور خودکار پیدا شد";

  const handles: Array<{
    name: CornerName;
    label: string;
  }> = [
    { name: "tl", label: "گوشهٔ بالا چپ صفحه" },
    { name: "tr", label: "گوشهٔ بالا راست صفحه" },
    { name: "br", label: "گوشهٔ پایین راست صفحه" },
    { name: "bl", label: "گوشهٔ پایین چپ صفحه" },
  ];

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
        <div
          ref={containerRef}
          className="relative shrink-0 touch-none overflow-visible shadow-2xl"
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
          <div
            className="absolute left-1/2 top-1/2 origin-center overflow-hidden"
            style={{
              transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
              width: rotation % 180 !== 0 ? `${(dimensions.height / dimensions.width) * 100}%` : "100%",
              height: rotation % 180 !== 0 ? `${(dimensions.width / dimensions.height) * 100}%` : "100%",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={image.src}
              alt="Photo preview"
              className="pointer-events-none h-full w-full object-fill"
              draggable={false}
            />
          </div>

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
            <line x1={corners.tl.x * 100} y1={(corners.tl.y + (corners.bl.y - corners.tl.y) / 3) * 100} x2={corners.tr.x * 100} y2={(corners.tr.y + (corners.br.y - corners.tr.y) / 3) * 100} stroke="rgba(255,255,255,.28)" strokeWidth=".35" vectorEffect="non-scaling-stroke" />
            <line x1={corners.bl.x * 100} y1={(corners.bl.y - (corners.bl.y - corners.tl.y) / 3) * 100} x2={corners.br.x * 100} y2={(corners.br.y - (corners.br.y - corners.tr.y) / 3) * 100} stroke="rgba(255,255,255,.28)" strokeWidth=".35" vectorEffect="non-scaling-stroke" />
          </svg>

          {handles.map(({ name, label }) => {
            const point: PageCorner = corners[name];
            return (
              <button
                key={name}
                type="button"
                aria-label={label}
                className="absolute z-10 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 touch-none place-items-center"
                style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
                onPointerDown={(event) => startDrag(event, name)}
              >
                <span className="h-5 w-5 rounded-full border-2 border-black/55 bg-white shadow-[0_2px_10px_rgba(0,0,0,.55)]" />
              </button>
            );
          })}
        </div>

        <div className="pointer-events-none absolute inset-x-3 top-1.5 flex justify-center">
          <span className="flex items-center gap-1.5 rounded-full bg-black/65 px-3 py-1.5 text-[11px] font-bold text-white/90 backdrop-blur">
            {detecting ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5 text-accent-2" />}
            {detecting ? "در حال تشخیص صفحه…" : status}
          </span>
        </div>
        <p className="pointer-events-none absolute inset-x-3 bottom-1 text-center text-[11px] font-medium text-white/75">
          چهار گوشهٔ صفحه را روی عکس بگذارید؛ کجی هنگام ذخیره صاف می‌شود.
        </p>
      </main>

      <div className="flex shrink-0 flex-col gap-2 border-t border-white/10 bg-black/55 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md sm:gap-3 sm:p-4">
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
            onClick={() => image && runDetection(image, rotation)}
            disabled={detecting}
            className="flex min-h-11 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-[12px] font-bold transition active:scale-95 disabled:opacity-55"
          >
            <ScanLine className="h-4 w-4 text-accent-2" />
            <span>تشخیص دوباره</span>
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
          {([
            ["free", t.aspectFree],
            ["1:1", t.aspectSquare],
            ["3:4", t.aspectBook],
          ] as const).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setAspect(mode)}
              aria-pressed={aspect === mode}
              className={`min-h-11 rounded-pill px-3.5 text-[12px] font-bold transition ${
                aspect === mode
                  ? "bg-accent-2 text-white shadow-cta"
                  : "bg-white/10 text-white/80"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:mt-1 sm:gap-3">
          <SecondaryButton
            onClick={onClose}
            className="border-white/20 bg-white/10 text-white hover:bg-white/20"
          >
            {t.cancel}
          </SecondaryButton>
          <CTAButton onClick={save} loading={saving || detecting}>
            <Check className="h-5 w-5" />
            {t.applyEdit}
          </CTAButton>
        </div>
      </div>
    </div>
  );
}
