"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, Square, ArrowLeft } from "lucide-react";
import { pickRecorderMime } from "@/lib/audio";
import { formatDuration, toFa } from "@/lib/persian";
import { t } from "@/lib/strings";
import { Banner } from "./forms";
import type { PageDTO, SyncPointDTO } from "@/lib/types";

/**
 * Record + live tagging (B5 step ۳). The current page image fills the middle; a jumbo
 * «صفحهٔ بعد ←» button captures a live timestamp on each page turn. Produces the recorded audio
 * Blob, the live sync points, and the total duration.
 */
export function Recorder({
  pages,
  onComplete,
}: {
  pages: PageDTO[];
  onComplete: (blob: Blob, syncPoints: SyncPointDTO[], durationSec: number) => void;
}) {
  const [status, setStatus] = useState<"idle" | "recording" | "paused" | "done">("idle");
  const [elapsed, setElapsed] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const syncRef = useRef<SyncPointDTO[]>([{ pageIndex: 0, timeSec: 0 }]);
  const startedAtRef = useRef(0);
  const accumulatedRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  const tick = () => {
    if (status !== "recording") return;
    setElapsed(accumulatedRef.current + (performance.now() - startedAtRef.current) / 1000);
    rafRef.current = requestAnimationFrame(tick);
  };

  // While paused the timer is frozen at the accumulated total; only add live delta when recording.
  const currentElapsed = () =>
    status === "recording"
      ? accumulatedRef.current + (performance.now() - startedAtRef.current) / 1000
      : accumulatedRef.current;

  const start = async () => {
    setError(null);
    try {
      setPageIndex(0);
      setElapsed(0);
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      streamRef.current = stream;
      const mime = pickRecorderMime();
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mime || "audio/webm" });
        streamRef.current?.getTracks().forEach((tr) => tr.stop());
        onComplete(blob, syncRef.current, currentElapsedFinal.current);
      };
      recorderRef.current = rec;
      syncRef.current = [{ pageIndex: 0, timeSec: 0 }];
      accumulatedRef.current = 0;
      startedAtRef.current = performance.now();
      rec.start();
      setStatus("recording");
    } catch {
      setError("دسترسی به میکروفون ممکن نشد. اجازهٔ میکروفون را بدهید.");
    }
  };

  const currentElapsedFinal = useRef(0);

  const nextPage = () => {
    if (status !== "recording" || pageIndex >= pages.length - 1) return;
    const time = Number(currentElapsed().toFixed(2));
    const target = pageIndex + 1;
    syncRef.current = [
      ...syncRef.current.filter((sp) => sp.pageIndex !== target),
      { pageIndex: target, timeSec: time },
    ].sort((a, b) => a.pageIndex - b.pageIndex);
    setPageIndex(target);
  };

  const pause = () => {
    if (!recorderRef.current || status !== "recording") return;
    recorderRef.current.pause();
    accumulatedRef.current = currentElapsed();
    setStatus("paused");
  };

  const resume = () => {
    if (!recorderRef.current || status !== "paused") return;
    startedAtRef.current = performance.now();
    recorderRef.current.resume();
    setStatus("recording");
  };

  const stop = () => {
    if (!recorderRef.current) return;
    currentElapsedFinal.current = Number(currentElapsed().toFixed(2));
    setStatus("done");
    recorderRef.current.stop();
  };

  useEffect(() => {
    if (status === "recording") {
      rafRef.current = requestAnimationFrame(tick);
      return () => {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
      };
    }
    // `tick` is a stable closure reading refs; re-running only on status change is intended.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const current = pages[pageIndex];

  if (status === "idle") {
    return (
      <div className="flex min-h-72 flex-col items-center justify-center gap-5 rounded-[22px] bg-cream/45 p-5 text-center">
        {error && <Banner>{error}</Banner>}
        <div>
          <p className="text-[17px] font-extrabold text-ink">آمادهٔ ضبط هستید؟</p>
          <p className="mt-1 text-[13px] leading-6 text-muted-2">
            شروع را بزنید و هنگام رسیدن به هر تصویر، «صفحهٔ بعد» را لمس کنید.
          </p>
        </div>
        <button
          onClick={start}
          className="hcta grid h-24 w-24 place-items-center rounded-full text-white transition active:scale-95"
          aria-label={t.recordNewAudio}
        >
          <span className="h-8 w-8 rounded-full bg-white" />
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(180px,0.8fr)_minmax(220px,1.2fr)] lg:items-center">
      <div>
        <div className="mb-3 flex items-center justify-between">
          <span className="fa-num rounded-pill bg-fill-2 px-3 py-1.5 text-[13px] font-bold text-ink">
            {t.pageXofY(toFa(pageIndex + 1), toFa(pages.length))}
          </span>
          <span className="flex items-center gap-2 text-[15px] font-bold text-danger-text">
            <span
              className={
                status === "recording"
                  ? "h-3 w-3 animate-rec-pulse rounded-full bg-danger-text"
                  : "h-3 w-3 rounded-full bg-muted"
              }
            />
            <span className="fa-num">{formatDuration(elapsed)}</span>
          </span>
        </div>
        <div className="relative mx-auto aspect-[3/4] w-full max-w-64 overflow-hidden rounded-[18px] bg-fill-2 shadow-card">
          {current && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={current.imageUrl}
              alt={t.pageLabel(toFa(pageIndex + 1))}
              className="h-full w-full object-cover"
            />
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-[20px] bg-cream/45 p-3 sm:p-4">
        <p className="text-[13px] leading-6 text-muted-2">
          وقتی خواندن این صفحه تمام شد، دکمهٔ بزرگ را بزنید تا زمان ورق خوردن ثبت شود.
        </p>
        <button
          onClick={nextPage}
          disabled={pageIndex >= pages.length - 1 || status !== "recording"}
          className="hcta flex min-h-20 w-full items-center justify-center gap-3 rounded-[20px] px-4 text-[19px] font-extrabold disabled:opacity-45"
        >
          {pageIndex >= pages.length - 1 ? "صفحهٔ آخر" : t.nextPage}
          <ArrowLeft className="h-7 w-7" />
        </button>

        <div className="grid grid-cols-2 gap-3 pt-1">
          {status === "recording" ? (
            <button
              onClick={pause}
              className="flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-fill-2 px-3 font-bold text-ink"
            >
              <Pause className="h-5 w-5" /> {t.pause}
            </button>
          ) : (
            <button
              onClick={resume}
              className="flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-fill-2 px-3 font-bold text-ink"
            >
              <Play className="h-5 w-5" /> {t.resume}
            </button>
          )}
          <button
            onClick={stop}
            className="flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-danger-text px-3 font-bold text-white"
          >
            <Square className="h-5 w-5" fill="currentColor" /> {t.stop}
          </button>
        </div>
      </div>
    </div>
  );
}
