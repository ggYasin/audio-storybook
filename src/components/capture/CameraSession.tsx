"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Images,
  Lightbulb,
  Loader2,
  RefreshCw,
  ScanLine,
  X,
} from "lucide-react";
import { clsx } from "clsx";
import {
  assessFrameQuality,
  captureWarningLabel,
  frameDifference,
  type CapturePageMode,
  type CaptureWarning,
  type FrameQuality,
} from "@/lib/capture-studio";

type CameraCapabilities = MediaTrackCapabilities & {
  torch?: boolean;
  zoom?: { min: number; max: number; step: number };
};

type ImageCaptureLike = { takePhoto: () => Promise<Blob> };
type ImageCaptureConstructor = new (track: MediaStreamTrack) => ImageCaptureLike;

export function CameraSession({
  pageMode,
  capturedCount,
  onCapture,
  onGallery,
  onClose,
}: {
  pageMode: CapturePageMode;
  capturedCount: number;
  onCapture: (blob: Blob) => Promise<void> | void;
  onGallery: () => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const previousFrameRef = useRef<Uint8ClampedArray | null>(null);
  const stableFramesRef = useRef(0);
  const waitingForMovementRef = useRef(false);
  const capturingRef = useRef(false);
  const captureRef = useRef<() => Promise<void>>(async () => undefined);

  const [starting, setStarting] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quality, setQuality] = useState<FrameQuality | null>(null);
  const [autoCapture, setAutoCapture] = useState(true);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torch, setTorch] = useState(false);
  const [zoomRange, setZoomRange] = useState<CameraCapabilities["zoom"]>();
  const [zoom, setZoom] = useState(1);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    let stopped = false;
    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("دوربین زنده در این مرورگر در دسترس نیست. از دوربین دستگاه یا گالری استفاده کنید.");
        setStarting(false);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 2560 },
            height: { ideal: 1440 },
          },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }
        const track = stream.getVideoTracks()[0];
        const capabilities = track.getCapabilities?.() as CameraCapabilities | undefined;
        setTorchSupported(Boolean(capabilities?.torch));
        if (capabilities?.zoom) {
          setZoomRange(capabilities.zoom);
          setZoom(Math.max(capabilities.zoom.min, Math.min(capabilities.zoom.max, 1)));
        }
      } catch (reason) {
        const denied =
          reason instanceof DOMException &&
          (reason.name === "NotAllowedError" || reason.name === "SecurityError");
        setError(
          denied
            ? "اجازهٔ دوربین داده نشد. می‌توانید دوربین دستگاه یا گالری را باز کنید."
            : "دوربین باز نشد. اتصال دوربین را بررسی کنید یا از گالری استفاده کنید.",
        );
      } finally {
        if (!stopped) setStarting(false);
      }
    };
    void start();
    return () => {
      stopped = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  const capture = useCallback(async () => {
    if (capturingRef.current) return;
    const stream = streamRef.current;
    const video = videoRef.current;
    if (!stream || !video || !video.videoWidth) return;
    capturingRef.current = true;
    setFlash(true);
    window.setTimeout(() => setFlash(false), 160);
    try {
      const track = stream.getVideoTracks()[0];
      const Constructor = (globalThis as typeof globalThis & {
        ImageCapture?: ImageCaptureConstructor;
      }).ImageCapture;
      let blob: Blob;
      if (Constructor) {
        blob = await new Constructor(track).takePhoto();
      } else {
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas unavailable");
        context.drawImage(video, 0, 0);
        blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob(
            (value) => (value ? resolve(value) : reject(new Error("Capture failed"))),
            "image/jpeg",
            0.94,
          ),
        );
      }
      await onCapture(blob);
      waitingForMovementRef.current = true;
      stableFramesRef.current = 0;
    } finally {
      capturingRef.current = false;
    }
  }, [onCapture]);

  useEffect(() => {
    captureRef.current = capture;
  }, [capture]);

  useEffect(() => {
    if (starting || error) return;
    const canvas = document.createElement("canvas");
    canvas.width = 240;
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video?.videoWidth || capturingRef.current) return;
      canvas.height = Math.max(120, Math.round((video.videoHeight / video.videoWidth) * 240));
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const frame = context.getImageData(0, 0, canvas.width, canvas.height).data;
      const sampledQuality = assessFrameQuality(frame, canvas.width, canvas.height);
      // The coach intentionally analyses a tiny frame. Resolution refers to the camera source,
      // not that thumbnail, otherwise auto-capture could never become ready.
      const sourceIsSmall = video.videoWidth * video.videoHeight < 640 * 480;
      const warnings: CaptureWarning[] = sampledQuality.warnings.filter(
        (warning) => warning !== "low-resolution",
      );
      if (sourceIsSmall) warnings.unshift("low-resolution");
      const nextQuality = {
        ...sampledQuality,
        warnings,
        acceptable: warnings.length === 0,
      };
      const difference = frameDifference(previousFrameRef.current, frame);
      previousFrameRef.current = new Uint8ClampedArray(frame);
      setQuality(nextQuality);

      if (waitingForMovementRef.current) {
        if (difference > 18) waitingForMovementRef.current = false;
        return;
      }
      stableFramesRef.current = nextQuality.acceptable && difference < 5
        ? stableFramesRef.current + 1
        : 0;
      if (autoCapture && stableFramesRef.current >= 3) {
        stableFramesRef.current = 0;
        void captureRef.current();
      }
    }, 620);
    return () => window.clearInterval(timer);
  }, [autoCapture, error, starting]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torch;
    try {
      await track.applyConstraints(
        { advanced: [{ torch: next }] } as unknown as MediaTrackConstraints,
      );
      setTorch(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const changeZoom = async (value: number) => {
    setZoom(value);
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints(
        { advanced: [{ zoom: value }] } as unknown as MediaTrackConstraints,
      );
    } catch {
      setZoomRange(undefined);
    }
  };

  const coach = error
    ? error
    : starting
      ? "در حال آماده‌کردن دوربین…"
      : quality?.warnings[0]
        ? captureWarningLabel(quality.warnings[0])
        : autoCapture
          ? "صفحه را داخل کادر ثابت نگه دارید؛ عکس خودکار گرفته می‌شود."
          : "صفحه را داخل کادر بگذارید و دکمهٔ عکس را بزنید.";

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-[#11100f] text-white" dir="rtl">
      <header className="flex min-h-16 items-center justify-between gap-3 border-b border-white/10 px-3 pt-[env(safe-area-inset-top)] sm:px-5">
        <button
          type="button"
          onClick={onClose}
          aria-label="بستن دوربین"
          className="grid h-12 w-12 place-items-center rounded-full bg-white/10"
        >
          <X className="h-5 w-5" />
        </button>
        <div className="min-w-0 text-center">
          <h2 className="truncate text-[16px] font-extrabold">عکس‌برداری از صفحه‌ها</h2>
          <p className="fa-num text-[11px] text-white/65">{capturedCount} عکس در این نوبت</p>
        </div>
        <button
          type="button"
          onClick={() => setAutoCapture((value) => !value)}
          aria-pressed={autoCapture}
          className={clsx(
            "flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[12px] font-bold",
            autoCapture ? "bg-accent-2 text-white" : "bg-white/10 text-white/75",
          )}
        >
          <ScanLine className="h-4 w-4" />
          خودکار
        </button>
      </header>

      <main className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <video
          ref={videoRef}
          muted
          playsInline
          className={clsx("h-full w-full object-contain", (starting || error) && "opacity-20")}
        />
        <div
          className={clsx(
            "pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 shadow-[0_0_0_999px_rgba(0,0,0,.28)] transition-colors",
            quality?.acceptable ? "border-emerald-400" : "border-white/75",
            pageMode === "DOUBLE_SPREAD"
              ? "aspect-[2/1] w-[min(88vw,82vh)]"
              : "aspect-[3/4] h-[min(70vh,84vw)]",
          )}
        >
          {pageMode === "DOUBLE_SPREAD" ? (
            <span className="absolute inset-y-0 left-1/2 border-l border-dashed border-white/55" />
          ) : null}
          <span className="absolute -left-0.5 -top-0.5 h-7 w-7 rounded-tl-xl border-l-4 border-t-4 border-accent-2" />
          <span className="absolute -right-0.5 -top-0.5 h-7 w-7 rounded-tr-xl border-r-4 border-t-4 border-accent-2" />
          <span className="absolute -bottom-0.5 -left-0.5 h-7 w-7 rounded-bl-xl border-b-4 border-l-4 border-accent-2" />
          <span className="absolute -bottom-0.5 -right-0.5 h-7 w-7 rounded-br-xl border-b-4 border-r-4 border-accent-2" />
        </div>

        {(starting || error) && (
          <div className="absolute inset-0 grid place-items-center px-8 text-center">
            <div className="max-w-md rounded-[22px] bg-black/65 p-5 backdrop-blur">
              {starting ? <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin" /> : <Camera className="mx-auto mb-3 h-8 w-8" />}
              <p className="text-[14px] leading-7">{coach}</p>
              {error ? (
                <button
                  type="button"
                  onClick={onGallery}
                  className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-white text-[14px] font-bold text-ink"
                >
                  <Images className="h-5 w-5" />
                  بازکردن دوربین دستگاه یا گالری
                </button>
              ) : null}
            </div>
          </div>
        )}
        <div className="pointer-events-none absolute inset-x-3 top-4 flex justify-center">
          <p className="max-w-[90%] rounded-full bg-black/60 px-4 py-2 text-center text-[12px] font-bold leading-5 backdrop-blur">
            {coach}
          </p>
        </div>
        {flash && <div className="pointer-events-none absolute inset-0 bg-white/80" />}
      </main>

      <footer className="shrink-0 border-t border-white/10 bg-black/55 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        {zoomRange ? (
          <label className="mx-auto mb-2 flex max-w-xs items-center gap-2 text-[11px] text-white/70">
            <span>بزرگ‌نمایی</span>
            <input
              dir="ltr"
              type="range"
              min={zoomRange.min}
              max={zoomRange.max}
              step={zoomRange.step || 0.1}
              value={zoom}
              onChange={(event) => void changeZoom(Number(event.currentTarget.value))}
              className="min-w-0 flex-1 accent-[var(--color-accent-2)]"
            />
          </label>
        ) : null}
        <div className="mx-auto grid max-w-sm grid-cols-[1fr_5rem_1fr] items-center gap-4">
          <button
            type="button"
            onClick={onGallery}
            className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-white/10 px-3 text-[12px] font-bold"
          >
            <Images className="h-5 w-5" />
            گالری
          </button>
          <button
            type="button"
            onClick={() => void capture()}
            disabled={starting || Boolean(error)}
            aria-label="گرفتن عکس"
            className="grid h-20 w-20 place-items-center rounded-full border-4 border-white bg-white/15 disabled:opacity-40"
          >
            {capturingRef.current ? <RefreshCw className="h-8 w-8 animate-spin" /> : <span className="h-14 w-14 rounded-full bg-white" />}
          </button>
          <button
            type="button"
            onClick={() => void toggleTorch()}
            disabled={!torchSupported}
            aria-pressed={torch}
            className={clsx(
              "flex min-h-12 items-center justify-center gap-2 rounded-full px-3 text-[12px] font-bold disabled:opacity-30",
              torch ? "bg-amber-300 text-black" : "bg-white/10",
            )}
          >
            <Lightbulb className="h-5 w-5" />
            چراغ
          </button>
        </div>
      </footer>
    </div>
  );
}
