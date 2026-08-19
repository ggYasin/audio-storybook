"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { clsx } from "clsx";
import {
  Check,
  Crop,
  Eye,
  Image as ImageIcon,
  Loader2,
  Redo2,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ScanLine,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import { detectCapturedPage, processCapturedPage } from "@/lib/capture-processing";
import {
  DEFAULT_CAPTURE_RECIPE,
  capturePresetLabel,
  captureWarningLabel,
  clamp01,
  gutterGuide,
  gutterRatioFromPoint,
  normalizeCaptureRecipe,
  rotateRecipe,
  type CapturePageMode,
  type CapturePreset,
  type CaptureRecipe,
  type CaptureWarning,
} from "@/lib/capture-studio";
import { CORNER_NAMES, FULL_FRAME_CORNERS, cloneCorners, type CornerName } from "@/lib/quad";

const PRESETS: CapturePreset[] = ["auto", "original", "color", "clear", "bw"];
const HANDLE = 54;
const CORNER_LABELS: Record<CornerName, string> = {
  tl: "بالا چپ",
  tr: "بالا راست",
  br: "پایین راست",
  bl: "پایین چپ",
};
const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

type EditorItem = {
  name: string;
  sourceBlob: Blob;
  sourceUrl: string;
  renderedUrl?: string;
  recipe: CaptureRecipe;
  warnings: CaptureWarning[];
};

const canvasToBlob = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Preview failed"))),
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

async function rotatedCanvas(source: Blob, rotation: number) {
  const image = await loadImage(source);
  const quarter = rotation % 180 !== 0;
  const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(
    1,
    Math.round((quarter ? image.naturalHeight : image.naturalWidth) * scale),
  );
  canvas.height = Math.max(
    1,
    Math.round((quarter ? image.naturalWidth : image.naturalHeight) * scale),
  );
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas unavailable");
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

const polygon = (recipe: CaptureRecipe) =>
  CORNER_NAMES.map((name) => `${recipe.corners[name].x * 100},${recipe.corners[name].y * 100}`).join(" ");

export function CapturePageEditor({
  item,
  pageMode,
  onCancel,
  onSave,
}: {
  item: EditorItem;
  pageMode: CapturePageMode;
  onCancel: () => void;
  onSave: (recipe: CaptureRecipe) => Promise<void>;
}) {
  const [history, setHistory] = useState<CaptureRecipe[]>([
    normalizeCaptureRecipe(item.recipe ?? DEFAULT_CAPTURE_RECIPE),
  ]);
  const [cursor, setCursor] = useState(0);
  const [tab, setTab] = useState<"crop" | "enhance">("crop");
  const [saving, setSaving] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(item.renderedUrl);
  const [originalPreviewUrl, setOriginalPreviewUrl] = useState<string>();
  const [showOriginal, setShowOriginal] = useState(false);
  const [cropSourceUrl, setCropSourceUrl] = useState(item.sourceUrl);
  const [cropSize, setCropSize] = useState({ width: 1, height: 1 });
  const [dragging, setDragging] = useState<CornerName | "gutter" | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const cropRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const cropPanelId = useId();
  const enhancePanelId = useId();
  const ownedUrls = useRef(new Set<string>());
  const cropUrlRef = useRef<string | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const originalUrlRef = useRef<string | null>(null);
  const detectAbortRef = useRef<AbortController | null>(null);
  const cancelRef = useRef(onCancel);
  const savingRef = useRef(saving);
  const recipe = history[cursor];
  cancelRef.current = onCancel;
  savingRef.current = saving;
  const divider = useMemo(
    () => gutterGuide(recipe.corners, recipe.gutter),
    [recipe.corners, recipe.gutter],
  );
  const activeCorner = dragging && dragging !== "gutter" ? recipe.corners[dragging] : null;
  const loupePosition = activeCorner
    ? {
        x: Math.min(0.86, Math.max(0.14, activeCorner.x + (activeCorner.x < 0.5 ? 0.18 : -0.18))),
        y: Math.min(0.84, Math.max(0.16, activeCorner.y + (activeCorner.y < 0.38 ? 0.2 : -0.2))),
      }
    : null;

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => {
      dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true });
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !savingRef.current) {
        event.preventDefault();
        cancelRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const controls = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE),
      ).filter((element) => element.offsetParent !== null);
      if (controls.length === 0) return;
      const first = controls[0];
      const last = controls.at(-1)!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus({ preventScroll: true });
    };
  }, []);

  const ownUrl = useCallback((blob: Blob) => {
    const url = URL.createObjectURL(blob);
    ownedUrls.current.add(url);
    return url;
  }, []);

  const replaceOwnedUrl = useCallback(
    (slot: React.MutableRefObject<string | null>, blob: Blob) => {
      if (slot.current && ownedUrls.current.has(slot.current)) {
        URL.revokeObjectURL(slot.current);
        ownedUrls.current.delete(slot.current);
      }
      const next = ownUrl(blob);
      slot.current = next;
      return next;
    },
    [ownUrl],
  );

  useEffect(
    () => () => {
      const detection = detectAbortRef.current;
      detectAbortRef.current = null;
      detection?.abort();
      for (const url of ownedUrls.current) URL.revokeObjectURL(url);
      ownedUrls.current.clear();
    },
    [],
  );

  const commit = useCallback(
    (next: CaptureRecipe) => {
      const normalized = normalizeCaptureRecipe(next);
      setHistory((current) => [...current.slice(0, cursor + 1), normalized].slice(-30));
      setCursor((current) => Math.min(current + 1, 29));
    },
    [cursor],
  );

  const replaceCurrent = useCallback((next: CaptureRecipe) => {
    const normalized = normalizeCaptureRecipe(next);
    setHistory((current) => current.map((entry, index) => (index === cursor ? normalized : entry)));
  }, [cursor]);

  useEffect(() => {
    let cancelled = false;
    void rotatedCanvas(item.sourceBlob, recipe.rotation)
      .then(async (canvas) => {
        if (cancelled) return;
        setCropSize({ width: canvas.width, height: canvas.height });
        const blob = await canvasToBlob(canvas);
        if (cancelled) return;
        setCropSourceUrl(replaceOwnedUrl(cropUrlRef, blob));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [item.sourceBlob, recipe.rotation, replaceOwnedUrl]);

  const geometryKey = useMemo(
    () => JSON.stringify({ rotation: recipe.rotation, corners: recipe.corners, gutter: recipe.gutter }),
    [recipe.corners, recipe.gutter, recipe.rotation],
  );

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setPreviewError(null);
    setPreviewing(true);
    const timer = window.setTimeout(() => {
      void processCapturedPage(item.sourceBlob, recipe, pageMode, controller.signal)
        .then((result) => {
          if (cancelled) return;
          setPreviewUrl(replaceOwnedUrl(previewUrlRef, result.blob));
        })
        .catch(() => {
          if (!cancelled) setPreviewError("پیش‌نمایش ساخته نشد؛ دوباره تلاش کنید.");
        })
        .finally(() => {
          if (!cancelled) setPreviewing(false);
        });
    }, 260);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [item.sourceBlob, pageMode, recipe, replaceOwnedUrl]);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const originalRecipe = { ...recipe, preset: "original" as const, intensity: 0 };
    const timer = window.setTimeout(() => {
      void processCapturedPage(item.sourceBlob, originalRecipe, pageMode, controller.signal)
        .then((result) => {
          if (!cancelled) {
            setOriginalPreviewUrl(replaceOwnedUrl(originalUrlRef, result.blob));
          }
        })
        .catch(() => undefined);
    }, 260);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timer);
    };
    // Only rebuild the comparison after geometry changes, not while moving the strength slider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geometryKey, item.sourceBlob, pageMode, replaceOwnedUrl]);

  const detect = async () => {
    detectAbortRef.current?.abort();
    const controller = new AbortController();
    detectAbortRef.current = controller;
    setDetecting(true);
    try {
      const result = await detectCapturedPage(item.sourceBlob, recipe.rotation, controller.signal);
      commit({ ...recipe, corners: cloneCorners(result.corners) });
      setPreviewError(result.detected ? null : "لبهٔ صفحه پیدا نشد؛ گوشه‌ها را دستی تنظیم کنید.");
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setPreviewError("یافتن خودکار صفحه انجام نشد؛ گوشه‌ها را دستی تنظیم کنید.");
    } finally {
      if (detectAbortRef.current === controller) {
        detectAbortRef.current = null;
        setDetecting(false);
      }
    }
  };

  const startHandle = (event: React.PointerEvent, target: CornerName | "gutter") => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    // A duplicate becomes the live drag entry; undo returns to the exact pointer-down recipe.
    setHistory((current) => [...current.slice(0, cursor + 1), normalizeCaptureRecipe(recipe)].slice(-30));
    setCursor((current) => Math.min(current + 1, 29));
    setDragging(target);
  };

  const moveHandle = (event: React.PointerEvent) => {
    if (!dragging) return;
    const bounds = cropRef.current?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) return;
    const x = clamp01((event.clientX - bounds.left) / bounds.width);
    const y = clamp01((event.clientY - bounds.top) / bounds.height);
    if (dragging === "gutter") {
      replaceCurrent({
        ...recipe,
        gutter: gutterRatioFromPoint(recipe.corners, { x, y }),
      });
    } else {
      replaceCurrent({
        ...recipe,
        corners: { ...recipe.corners, [dragging]: { x, y } },
      });
    }
  };

  const stopHandle = () => setDragging(null);

  const save = async () => {
    setSaving(true);
    try {
      await onSave(recipe);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[75] flex flex-col bg-[#171513] text-white"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      dir="rtl"
    >
      <header className="flex min-h-16 shrink-0 items-center justify-between gap-2 border-b border-white/10 px-3 pt-[env(safe-area-inset-top)] sm:px-5">
        <button type="button" onClick={onCancel} aria-label="بستن ویرایشگر" className="grid h-12 w-12 place-items-center rounded-full bg-white/10">
          <X className="h-5 w-5" />
        </button>
        <div className="min-w-0 text-center">
          <h2 id={titleId} className="truncate text-[15px] font-extrabold">اصلاح صفحه</h2>
          <p className="max-w-56 truncate text-[10px] text-white/55">{item.name}</p>
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving}
          className="flex min-h-11 items-center gap-1.5 rounded-full bg-accent-2 px-4 text-[13px] font-bold disabled:opacity-50"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          تأیید
        </button>
      </header>

      <div className="grid shrink-0 grid-cols-2 border-b border-white/10 px-3 pt-2" role="tablist" aria-label="ابزار ویرایش صفحه">
        <button
          type="button"
          onClick={() => setTab("crop")}
          role="tab"
          aria-selected={tab === "crop"}
          aria-controls={cropPanelId}
          className={clsx("flex min-h-12 items-center justify-center gap-2 border-b-2 text-[13px] font-bold", tab === "crop" ? "border-accent-2 text-white" : "border-transparent text-white/55")}
        >
          <Crop className="h-4 w-4" />
          برش و زاویه
        </button>
        <button
          type="button"
          onClick={() => setTab("enhance")}
          role="tab"
          aria-selected={tab === "enhance"}
          aria-controls={enhancePanelId}
          className={clsx("flex min-h-12 items-center justify-center gap-2 border-b-2 text-[13px] font-bold", tab === "enhance" ? "border-accent-2 text-white" : "border-transparent text-white/55")}
        >
          <Sparkles className="h-4 w-4" />
          بهبود تصویر
        </button>
      </div>

      <main
        id={tab === "crop" ? cropPanelId : enhancePanelId}
        role="tabpanel"
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-5 sm:p-8"
      >
        {tab === "crop" ? (
          <div
            ref={cropRef}
            className="relative max-h-full max-w-full touch-none select-none overflow-hidden shadow-2xl"
            style={{
              aspectRatio: `${cropSize.width} / ${cropSize.height}`,
              width: `min(100%, calc(100cqh * ${cropSize.width / cropSize.height}))`,
            }}
            onPointerMove={moveHandle}
            onPointerUp={stopHandle}
            onPointerCancel={stopHandle}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cropSourceUrl} alt="صفحهٔ اصلی" className="pointer-events-none absolute inset-0 h-full w-full object-fill" draggable={false} />
            <div
              className="pointer-events-none absolute inset-0 bg-black/55"
              style={{
                clipPath: `polygon(0% 0%,100% 0%,100% 100%,0% 100%,0% 0%,${recipe.corners.tl.x * 100}% ${recipe.corners.tl.y * 100}%,${recipe.corners.bl.x * 100}% ${recipe.corners.bl.y * 100}%,${recipe.corners.br.x * 100}% ${recipe.corners.br.y * 100}%,${recipe.corners.tr.x * 100}% ${recipe.corners.tr.y * 100}%,${recipe.corners.tl.x * 100}% ${recipe.corners.tl.y * 100}%)`,
              }}
            />
            <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <polygon points={polygon(recipe)} fill="none" stroke="white" strokeWidth="0.7" vectorEffect="non-scaling-stroke" />
              {pageMode === "DOUBLE_SPREAD" ? (
                <line
                  x1={divider.top.x * 100}
                  y1={divider.top.y * 100}
                  x2={divider.bottom.x * 100}
                  y2={divider.bottom.y * 100}
                  stroke="var(--color-accent-2)"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                  vectorEffect="non-scaling-stroke"
                />
              ) : null}
            </svg>
            {CORNER_NAMES.map((name) => (
              <button
                key={name}
                type="button"
                onPointerDown={(event) => startHandle(event, name)}
                aria-label={`تنظیم گوشهٔ ${CORNER_LABELS[name]}`}
                className="absolute z-10 grid -translate-x-1/2 -translate-y-1/2 place-items-center touch-none"
                style={{ left: `${recipe.corners[name].x * 100}%`, top: `${recipe.corners[name].y * 100}%`, width: HANDLE, height: HANDLE }}
              >
                <span className={clsx("h-6 w-6 rounded-full border-[3px] border-black/50 bg-white shadow-lg", dragging === name && "border-accent-2")} />
              </button>
            ))}
            {pageMode === "DOUBLE_SPREAD" ? (
              <button
                type="button"
                onPointerDown={(event) => startHandle(event, "gutter")}
                aria-label="تنظیم خط وسط کتاب"
                className="absolute z-20 grid -translate-x-1/2 -translate-y-1/2 touch-none place-items-center"
                style={{
                  left: `${divider.midpoint.x * 100}%`,
                  top: `${divider.midpoint.y * 100}%`,
                  width: HANDLE,
                  height: HANDLE,
                }}
              >
                <span className="grid h-11 w-11 place-items-center rounded-full bg-accent-2 text-[10px] font-bold shadow-lg">عطف</span>
              </button>
            ) : null}
            {activeCorner && loupePosition ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute z-30 h-24 w-24 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full border-4 border-white bg-black shadow-[0_8px_30px_rgba(0,0,0,.55)]"
                style={{
                  left: `${loupePosition.x * 100}%`,
                  top: `${loupePosition.y * 100}%`,
                  backgroundImage: `url(${JSON.stringify(cropSourceUrl)})`,
                  // With a 3× background, this offset puts the active source pixel—not merely
                  // the same percentage of the thumbnail—under the centre crosshair.
                  backgroundPosition: `${((3 * activeCorner.x - 0.5) / 2) * 100}% ${((3 * activeCorner.y - 0.5) / 2) * 100}%`,
                  backgroundRepeat: "no-repeat",
                  backgroundSize: "300% 300%",
                }}
              >
                <span className="absolute left-1/2 top-2 bottom-2 border-l border-accent-2" />
                <span className="absolute left-2 right-2 top-1/2 border-t border-accent-2" />
                <span className="absolute left-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-accent-2" />
              </div>
            ) : null}
          </div>
        ) : (
          <div className="relative flex h-full w-full items-center justify-center">
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={showOriginal && originalPreviewUrl ? originalPreviewUrl : previewUrl}
                alt="پیش‌نمایش صفحهٔ اصلاح‌شده"
                className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
              />
            ) : (
              <Loader2 className="h-8 w-8 animate-spin text-white/70" />
            )}
            {previewing ? <span className="absolute left-3 top-3 rounded-full bg-black/55 p-2"><RefreshCw className="h-4 w-4 animate-spin" /></span> : null}
          </div>
        )}
      </main>

      <footer className="shrink-0 border-t border-white/10 bg-black/40 px-3 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-5">
        {tab === "crop" ? (
          <>
            <p className="mb-2 text-center text-[11px] text-white/60">
              {pageMode === "DOUBLE_SPREAD" ? "گوشه‌های دو صفحه و سپس خط وسط عطف را تنظیم کنید." : "هر چهار گوشه را روی گوشه‌های واقعی صفحه بگذارید."}
            </p>
            {pageMode === "DOUBLE_SPREAD" ? (
              <label className="mx-auto mb-3 flex max-w-xl items-center gap-3 text-[11px] text-white/70">
                <span>راست</span>
                <input
                  dir="ltr"
                  type="range"
                  min="0.25"
                  max="0.75"
                  step="0.01"
                  value={recipe.gutter}
                  onChange={(event) =>
                    replaceCurrent({ ...recipe, gutter: Number(event.currentTarget.value) })
                  }
                  className="min-w-0 flex-1 accent-[var(--color-accent-2)]"
                  aria-label="محل خط عطف در تصویر اصلی"
                  aria-valuetext={`${Math.round(recipe.gutter * 100)} درصد از سمت چپ تصویر`}
                />
                <span>چپ</span>
              </label>
            ) : null}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button type="button" onClick={() => commit(rotateRecipe(recipe, -1))} className="grid h-12 w-12 place-items-center rounded-full bg-white/10" aria-label="چرخش به چپ"><RotateCcw className="h-5 w-5" /></button>
              <button type="button" onClick={() => void detect()} disabled={detecting} className="flex min-h-12 items-center gap-2 rounded-full bg-white/10 px-4 text-[12px] font-bold disabled:opacity-50">
                {detecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4 text-accent-2" />}
                یافتن صفحه
              </button>
              <button type="button" onClick={() => commit({ ...recipe, corners: cloneCorners(FULL_FRAME_CORNERS), gutter: 0.5 })} className="flex min-h-12 items-center gap-2 rounded-full bg-white/10 px-3 text-[12px] font-bold"><ImageIcon className="h-4 w-4" />کل عکس</button>
              <button type="button" onClick={() => commit(rotateRecipe(recipe, 1))} className="grid h-12 w-12 place-items-center rounded-full bg-white/10" aria-label="چرخش به راست"><RotateCw className="h-5 w-5" /></button>
            </div>
          </>
        ) : (
          <>
            <div className="no-scrollbar mb-3 flex gap-2 overflow-x-auto pb-1">
              {PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => commit({ ...recipe, preset })}
                  aria-pressed={recipe.preset === preset}
                  className={clsx("min-h-11 shrink-0 rounded-full px-4 text-[12px] font-bold", recipe.preset === preset ? "bg-accent-2 text-white" : "bg-white/10 text-white/70")}
                >
                  {capturePresetLabel(preset)}
                </button>
              ))}
            </div>
            <div className="mx-auto flex max-w-xl items-center gap-3">
              <span className="text-[11px] text-white/60">کم</span>
              <input
                dir="ltr"
                type="range"
                min="0"
                max="1"
                step="0.02"
                value={recipe.intensity}
                disabled={recipe.preset === "original"}
                onChange={(event) => replaceCurrent({ ...recipe, intensity: Number(event.currentTarget.value) })}
                className="min-w-0 flex-1 accent-[var(--color-accent-2)] disabled:opacity-30"
                aria-label="شدت بهبود تصویر"
              />
              <span className="text-[11px] text-white/60">زیاد</span>
              <button
                type="button"
                onPointerDown={() => setShowOriginal(true)}
                onPointerUp={() => setShowOriginal(false)}
                onPointerCancel={() => setShowOriginal(false)}
                onPointerLeave={() => setShowOriginal(false)}
                onKeyDown={(event) => {
                  if (event.key === " " || event.key === "Enter") setShowOriginal(true);
                }}
                onKeyUp={(event) => {
                  if (event.key === " " || event.key === "Enter") setShowOriginal(false);
                }}
                onBlur={() => setShowOriginal(false)}
                className="flex min-h-11 items-center gap-1.5 rounded-full bg-white/10 px-3 text-[11px] font-bold"
              >
                <Eye className="h-4 w-4" />
                نگه‌دار: قبل
              </button>
            </div>
          </>
        )}

        <div className="mt-2 flex items-center justify-between" aria-live="polite">
          <div className="flex gap-1">
            <button type="button" onClick={() => setCursor((value) => Math.max(0, value - 1))} disabled={cursor === 0} aria-label="واگرد" className="grid h-11 w-11 place-items-center rounded-full bg-white/5 disabled:opacity-25"><Undo2 className="h-4 w-4" /></button>
            <button type="button" onClick={() => setCursor((value) => Math.min(history.length - 1, value + 1))} disabled={cursor >= history.length - 1} aria-label="از نو" className="grid h-11 w-11 place-items-center rounded-full bg-white/5 disabled:opacity-25"><Redo2 className="h-4 w-4" /></button>
          </div>
          {previewError ? (
            <p className="max-w-[70%] text-[10px] text-amber-200">{previewError}</p>
          ) : item.warnings.length > 0 ? (
            <p className="max-w-[70%] truncate text-[10px] text-amber-200">{captureWarningLabel(item.warnings[0])}</p>
          ) : (
            <p className="text-[10px] text-emerald-300">صفحه آماده است.</p>
          )}
        </div>
      </footer>
    </div>
  );
}
