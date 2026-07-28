"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { RotateCw, RotateCcw, RefreshCw, Check, X, Crop as CropIcon } from "lucide-react";
import { t } from "@/lib/strings";
import { toFa } from "@/lib/persian";
import { CTAButton, SecondaryButton } from "./ui";

export interface CropRect {
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export type AspectRatioMode = "free" | "1:1" | "3:4";

interface PhotoEditorModalProps {
  open: boolean;
  file: File | null;
  initialAspect?: AspectRatioMode;
  queuePosition?: { current: number; total: number };
  onClose: () => void;
  onConfirm: (editedFile: File) => void;
}

function cropForAspect(
  image: HTMLImageElement,
  rotation: number,
  mode: AspectRatioMode,
): CropRect {
  if (mode === "free") return { x: 0, y: 0, w: 1, h: 1 };

  const isQuarterTurn = rotation % 180 !== 0;
  const rotatedWidth = isQuarterTurn ? image.height : image.width;
  const rotatedHeight = isQuarterTurn ? image.width : image.height;
  const targetRatio = mode === "1:1" ? 1 : 3 / 4;

  let width = 1;
  let height = (rotatedWidth / rotatedHeight) / targetRatio;
  if (height > 1) {
    height = 1;
    width = (rotatedHeight / rotatedWidth) * targetRatio;
  }

  return {
    x: (1 - width) / 2,
    y: (1 - height) / 2,
    w: width,
    h: height,
  };
}

export function PhotoEditorModal({
  open,
  file,
  initialAspect = "free",
  queuePosition,
  onClose,
  onConfirm,
}: PhotoEditorModalProps) {
  const [imgElement, setImgElement] = useState<HTMLImageElement | null>(null);
  const [rotation, setRotation] = useState<number>(0); // 0, 90, 180, 270
  const [crop, setCrop] = useState<CropRect>({ x: 0, y: 0, w: 1, h: 1 });
  const [aspect, setAspect] = useState<AspectRatioMode>("free");
  const [saving, setSaving] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const activeDragRef = useRef<{
    type: "move" | "tl" | "tr" | "bl" | "br";
    startX: number;
    startY: number;
    initialCrop: CropRect;
  } | null>(null);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  // Load image element when file changes
  useEffect(() => {
    if (!open || !file) {
      setImgElement(null);
      setRotation(0);
      setCrop({ x: 0, y: 0, w: 1, h: 1 });
      setAspect(initialAspect);
      return;
    }

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImgElement(img);
      setRotation(0);
      setCrop(cropForAspect(img, 0, initialAspect));
      setAspect(initialAspect);
    };
    img.src = url;

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [open, file, initialAspect]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusFrame = window.requestAnimationFrame(() => {
      dialogRef.current
        ?.querySelector<HTMLElement>("button")
        ?.focus({ preventScroll: true });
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

  // Rotated dimensions
  const getRotatedDimensions = useCallback(() => {
    if (!imgElement) return { w: 0, h: 0 };
    const is90 = rotation % 180 !== 0;
    return {
      w: is90 ? imgElement.height : imgElement.width,
      h: is90 ? imgElement.width : imgElement.height,
    };
  }, [imgElement, rotation]);

  // Apply Aspect ratio helper
  const applyAspectRatio = useCallback(
    (mode: AspectRatioMode, currentRotation: number) => {
      if (!imgElement) return;
      setAspect(mode);
      if (mode !== "free") setCrop(cropForAspect(imgElement, currentRotation, mode));
    },
    [imgElement]
  );

  // Rotate handlers
  const handleRotate = (delta: number) => {
    const nextRot = (rotation + delta + 360) % 360;
    setRotation(nextRot);
    if (aspect !== "free") {
      applyAspectRatio(aspect, nextRot);
    } else {
      setCrop({ x: 0, y: 0, w: 1, h: 1 });
    }
  };

  const handleReset = () => {
    setRotation(0);
    setCrop(imgElement ? cropForAspect(imgElement, 0, initialAspect) : { x: 0, y: 0, w: 1, h: 1 });
    setAspect(initialAspect);
  };

  // Pointer drag logic for crop box
  const handlePointerDown = (
    e: React.PointerEvent,
    type: "move" | "tl" | "tr" | "bl" | "br"
  ) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);

    activeDragRef.current = {
      type,
      startX: e.clientX,
      startY: e.clientY,
      initialCrop: { ...crop },
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!activeDragRef.current || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const { type, startX, startY, initialCrop } = activeDragRef.current;
    const dx = (e.clientX - startX) / rect.width;
    const dy = (e.clientY - startY) / rect.height;

    let { x, y, w, h } = initialCrop;
    const MIN_SIZE = 0.1;

    if (type === "move") {
      x = Math.max(0, Math.min(1 - w, initialCrop.x + dx));
      y = Math.max(0, Math.min(1 - h, initialCrop.y + dy));
    } else if (aspect !== "free") {
      const horizontalScale =
        type === "tl" || type === "bl"
          ? (initialCrop.w - dx) / initialCrop.w
          : (initialCrop.w + dx) / initialCrop.w;
      const verticalScale =
        type === "tl" || type === "tr"
          ? (initialCrop.h - dy) / initialCrop.h
          : (initialCrop.h + dy) / initialCrop.h;
      const scale =
        Math.abs(horizontalScale - 1) > Math.abs(verticalScale - 1)
          ? horizontalScale
          : verticalScale;
      const right = initialCrop.x + initialCrop.w;
      const bottom = initialCrop.y + initialCrop.h;
      const maxHorizontalScale =
        type === "tl" || type === "bl"
          ? right / initialCrop.w
          : (1 - initialCrop.x) / initialCrop.w;
      const maxVerticalScale =
        type === "tl" || type === "tr"
          ? bottom / initialCrop.h
          : (1 - initialCrop.y) / initialCrop.h;
      const minScale = Math.max(MIN_SIZE / initialCrop.w, MIN_SIZE / initialCrop.h);
      const nextScale = Math.max(
        minScale,
        Math.min(maxHorizontalScale, maxVerticalScale, scale),
      );
      w = initialCrop.w * nextScale;
      h = initialCrop.h * nextScale;
      x = type === "tl" || type === "bl" ? right - w : initialCrop.x;
      y = type === "tl" || type === "tr" ? bottom - h : initialCrop.y;
    } else if (type === "tl") {
      const right = initialCrop.x + initialCrop.w;
      const bottom = initialCrop.y + initialCrop.h;
      x = Math.max(0, Math.min(right - MIN_SIZE, initialCrop.x + dx));
      y = Math.max(0, Math.min(bottom - MIN_SIZE, initialCrop.y + dy));
      w = right - x;
      h = bottom - y;
    } else if (type === "tr") {
      const left = initialCrop.x;
      const bottom = initialCrop.y + initialCrop.h;
      const right = Math.min(1, Math.max(left + MIN_SIZE, initialCrop.x + initialCrop.w + dx));
      y = Math.max(0, Math.min(bottom - MIN_SIZE, initialCrop.y + dy));
      x = left;
      w = right - left;
      h = bottom - y;
    } else if (type === "bl") {
      const right = initialCrop.x + initialCrop.w;
      const top = initialCrop.y;
      x = Math.max(0, Math.min(right - MIN_SIZE, initialCrop.x + dx));
      const bottom = Math.min(1, Math.max(top + MIN_SIZE, initialCrop.y + initialCrop.h + dy));
      w = right - x;
      h = bottom - top;
      y = top;
    } else if (type === "br") {
      const left = initialCrop.x;
      const top = initialCrop.y;
      const right = Math.min(1, Math.max(left + MIN_SIZE, initialCrop.x + initialCrop.w + dx));
      const bottom = Math.min(1, Math.max(top + MIN_SIZE, initialCrop.y + initialCrop.h + dy));
      x = left;
      y = top;
      w = right - left;
      h = bottom - top;
    }

    setCrop({ x, y, w, h });
  };

  const handlePointerUp = () => {
    activeDragRef.current = null;
  };

  const handlePointerCancel = () => {
    activeDragRef.current = null;
  };

  // Perform canvas crop & rotation rendering and export File
  const handleSave = async () => {
    if (!imgElement || !file) return;
    setSaving(true);

    try {
      const is90 = rotation % 180 !== 0;
      const origW = imgElement.width;
      const origH = imgElement.height;
      const rotW = is90 ? origH : origW;
      const rotH = is90 ? origW : origH;

      // 1. Draw rotated full image onto offscreen canvas
      const rotCanvas = document.createElement("canvas");
      rotCanvas.width = rotW;
      rotCanvas.height = rotH;
      const rotCtx = rotCanvas.getContext("2d");

      if (!rotCtx) throw new Error("Could not get canvas context");

      rotCtx.translate(rotW / 2, rotH / 2);
      rotCtx.rotate((rotation * Math.PI) / 180);
      rotCtx.drawImage(imgElement, -origW / 2, -origH / 2);

      // 2. Crop selection
      const cropPxX = Math.round(crop.x * rotW);
      const cropPxY = Math.round(crop.y * rotH);
      const cropPxW = Math.round(crop.w * rotW);
      const cropPxH = Math.round(crop.h * rotH);

      const outCanvas = document.createElement("canvas");
      outCanvas.width = Math.max(1, cropPxW);
      outCanvas.height = Math.max(1, cropPxH);
      const outCtx = outCanvas.getContext("2d");

      if (!outCtx) throw new Error("Could not get output canvas context");

      outCtx.drawImage(
        rotCanvas,
        cropPxX,
        cropPxY,
        cropPxW,
        cropPxH,
        0,
        0,
        outCanvas.width,
        outCanvas.height
      );

      // 3. Export to File
      const mimeType = file.type || "image/jpeg";
      outCanvas.toBlob(
        (blob) => {
          if (blob) {
            const editedFile = new File([blob], file.name, {
              type: mimeType,
              lastModified: Date.now(),
            });
            onConfirm(editedFile);
          }
          setSaving(false);
        },
        mimeType,
        0.92
      );
    } catch (err) {
      console.error("Failed to edit photo", err);
      setSaving(false);
    }
  };

  if (!open || !file || !imgElement) return null;

  const { w: rotW, h: rotH } = getRotatedDimensions();
  const isQuarterTurn = rotation % 180 !== 0;
  const previewRatio = rotW / rotH;

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-50 flex flex-col overscroll-none bg-black/90 text-white backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label={t.editPhoto}
    >
      {/* Header */}
      <header className="flex min-h-14 shrink-0 items-center justify-between border-b border-white/10 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4">
        <button
          type="button"
          onClick={onClose}
          className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-white transition active:scale-95"
          aria-label={t.cancel}
        >
          <X className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-2 text-[16px] font-extrabold text-white">
          <CropIcon className="h-5 w-5 text-accent-2" />
          <span>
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
          onClick={handleReset}
          className="flex h-12 items-center gap-1.5 rounded-full bg-white/10 px-3 text-[13px] font-bold text-white/90 transition active:scale-95"
        >
          <RefreshCw className="h-4 w-4" />
          <span>{t.resetEdit}</span>
        </button>
      </header>

      {/* Main Preview & Crop Area */}
      <main className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-6 py-3 select-none [container-type:size] sm:px-12 sm:py-4">
        <div
          ref={containerRef}
          className="relative shrink-0 touch-none shadow-2xl"
          style={{
            aspectRatio: `${rotW} / ${rotH}`,
            width: `min(100%, calc(100cqh * ${previewRatio}))`,
            maxWidth: "100%",
            maxHeight: "100%",
            touchAction: "none",
            overscrollBehavior: "none",
          }}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onContextMenu={(event) => event.preventDefault()}
        >
          {/* Rotated Image Display */}
          <div
            className="absolute left-1/2 top-1/2 origin-center overflow-hidden transition-transform duration-200"
            style={{
              transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
              width: isQuarterTurn ? `${(rotH / rotW) * 100}%` : "100%",
              height: isQuarterTurn ? `${(rotW / rotH) * 100}%` : "100%",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imgElement.src}
              alt="Photo preview"
              className="pointer-events-none h-full w-full object-fill"
              draggable={false}
            />
          </div>

          {/* Crop Overlay Mask */}
          <div
            className="absolute inset-0 bg-black/60 pointer-events-none"
            style={{
              clipPath: `polygon(
                0% 0%, 100% 0%, 100% 100%, 0% 100%, 0% 0%,
                ${crop.x * 100}% ${crop.y * 100}%,
                ${crop.x * 100}% ${(crop.y + crop.h) * 100}%,
                ${(crop.x + crop.w) * 100}% ${(crop.y + crop.h) * 100}%,
                ${(crop.x + crop.w) * 100}% ${crop.y * 100}%,
                ${crop.x * 100}% ${crop.y * 100}%
              )`,
            }}
          />

          {/* Active Interactive Crop Box */}
          <div
            className="absolute cursor-move touch-none border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.5)]"
            style={{
              left: `${crop.x * 100}%`,
              top: `${crop.y * 100}%`,
              width: `${crop.w * 100}%`,
              height: `${crop.h * 100}%`,
            }}
            onPointerDown={(e) => handlePointerDown(e, "move")}
          >
            {/* Grid lines */}
            <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">
              <div className="border-r border-b border-white/25" />
              <div className="border-r border-b border-white/25" />
              <div className="border-b border-white/25" />
              <div className="border-r border-b border-white/25" />
              <div className="border-r border-b border-white/25" />
              <div className="border-b border-white/25" />
              <div className="border-r border-white/25" />
              <div className="border-r border-white/25" />
              <div />
            </div>

            {/* Corner Resize Handles */}
            <button
              type="button"
              aria-label="تغییر اندازه از گوشهٔ بالا چپ"
              className="absolute -left-6 -top-6 grid h-12 w-12 cursor-nwse-resize touch-none place-items-center"
              onPointerDown={(e) => handlePointerDown(e, "tl")}
            >
              <span className="h-5 w-5 rounded-full border-2 border-black/50 bg-white shadow-md" />
            </button>
            <button
              type="button"
              aria-label="تغییر اندازه از گوشهٔ بالا راست"
              className="absolute -right-6 -top-6 grid h-12 w-12 cursor-nesw-resize touch-none place-items-center"
              onPointerDown={(e) => handlePointerDown(e, "tr")}
            >
              <span className="h-5 w-5 rounded-full border-2 border-black/50 bg-white shadow-md" />
            </button>
            <button
              type="button"
              aria-label="تغییر اندازه از گوشهٔ پایین چپ"
              className="absolute -bottom-6 -left-6 grid h-12 w-12 cursor-nesw-resize touch-none place-items-center"
              onPointerDown={(e) => handlePointerDown(e, "bl")}
            >
              <span className="h-5 w-5 rounded-full border-2 border-black/50 bg-white shadow-md" />
            </button>
            <button
              type="button"
              aria-label="تغییر اندازه از گوشهٔ پایین راست"
              className="absolute -bottom-6 -right-6 grid h-12 w-12 cursor-nwse-resize touch-none place-items-center"
              onPointerDown={(e) => handlePointerDown(e, "br")}
            >
              <span className="h-5 w-5 rounded-full border-2 border-black/50 bg-white shadow-md" />
            </button>
          </div>
        </div>
        <p className="pointer-events-none absolute inset-x-3 bottom-1 text-center text-[11px] font-medium text-white/70">
          کادر را جابه‌جا کنید و برای تغییر اندازه، گوشه‌ها را بکشید.
        </p>
      </main>

      {/* Control Bar: Rotation & Aspect ratio */}
      <div className="flex shrink-0 flex-col gap-2 border-t border-white/10 bg-black/50 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md sm:gap-3 sm:p-4">
        <div className="flex items-center justify-center gap-2 sm:gap-3">
          {/* Rotate counter clockwise */}
          <button
            type="button"
            onClick={() => handleRotate(-90)}
            className="flex min-h-12 items-center gap-2 rounded-xl bg-white/10 px-4 text-[13px] font-bold text-white transition active:scale-95"
            title={t.rotateCounterClockwise}
          >
            <RotateCcw className="h-4 w-4" />
            <span>90° -</span>
          </button>

          {/* Rotate clockwise */}
          <button
            type="button"
            onClick={() => handleRotate(90)}
            className="flex min-h-12 items-center gap-2 rounded-xl bg-white/10 px-4 text-[13px] font-bold text-white transition active:scale-95"
            title={t.rotateClockwise}
          >
            <RotateCw className="h-4 w-4" />
            <span>+ 90°</span>
          </button>
        </div>

        {/* Aspect Ratio Chips */}
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => applyAspectRatio("free", rotation)}
            aria-pressed={aspect === "free"}
            className={`min-h-12 rounded-pill px-3.5 text-[12px] font-bold transition ${
              aspect === "free"
                ? "bg-accent-2 text-white shadow-cta"
                : "bg-white/10 text-white/80"
            }`}
          >
            {t.aspectFree}
          </button>
          <button
            type="button"
            onClick={() => applyAspectRatio("1:1", rotation)}
            aria-pressed={aspect === "1:1"}
            className={`min-h-12 rounded-pill px-3.5 text-[12px] font-bold transition ${
              aspect === "1:1"
                ? "bg-accent-2 text-white shadow-cta"
                : "bg-white/10 text-white/80"
            }`}
          >
            {t.aspectSquare}
          </button>
          <button
            type="button"
            onClick={() => applyAspectRatio("3:4", rotation)}
            aria-pressed={aspect === "3:4"}
            className={`min-h-12 rounded-pill px-3.5 text-[12px] font-bold transition ${
              aspect === "3:4"
                ? "bg-accent-2 text-white shadow-cta"
                : "bg-white/10 text-white/80"
            }`}
          >
            {t.aspectBook}
          </button>
        </div>

        {/* Bottom Actions */}
        <div className="grid grid-cols-2 gap-2 sm:mt-1 sm:gap-3">
          <SecondaryButton
            onClick={onClose}
            className="border-white/20 bg-white/10 text-white hover:bg-white/20"
          >
            {t.cancel}
          </SecondaryButton>
          <CTAButton onClick={handleSave} loading={saving}>
            <Check className="h-5 w-5" />
            {t.applyEdit}
          </CTAButton>
        </div>
      </div>
    </div>
  );
}
