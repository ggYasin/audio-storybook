"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Pause, Play, Square } from "lucide-react";
import { pickRecorderMime } from "@/lib/audio";
import { formatDuration } from "@/lib/persian";
import { t } from "@/lib/strings";
import { BookSpreadView } from "@/components/BookSpreadView";
import { Banner, Num } from "@/components/forms";
import type { ChildSpread } from "@/lib/childBook";
import type { SpreadCueDTO } from "@/lib/types";

/** Records narration and one timestamp for each visible spread. */
export function Recorder({
  spreads,
  onComplete,
}: {
  spreads: ChildSpread[];
  onComplete: (blob: Blob, cues: SpreadCueDTO[], durationSec: number) => void;
}) {
  const [status, setStatus] = useState<"idle" | "recording" | "paused" | "done">("idle");
  const [elapsed, setElapsed] = useState(0);
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cueRef = useRef<SpreadCueDTO[]>([]);
  const startedAtRef = useRef(0);
  const accumulatedRef = useRef(0);
  const finalElapsedRef = useRef(0);

  const currentElapsed = () =>
    status === "recording"
      ? accumulatedRef.current + (performance.now() - startedAtRef.current) / 1000
      : accumulatedRef.current;

  const start = async () => {
    if (!spreads[0]) return;
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      const mime = pickRecorderMime();
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      cueRef.current = [{ spreadId: spreads[0].id, spreadIndex: 0, timeSec: 0 }];
      accumulatedRef.current = 0;
      startedAtRef.current = performance.now();
      setElapsed(0);
      setSpreadIndex(0);

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mime || "audio/webm" });
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        onComplete(blob, cueRef.current, finalElapsedRef.current);
      };
      recorder.start();
      setStatus("recording");
    } catch {
      setError("دسترسی به میکروفون ممکن نشد. اجازهٔ میکروفون را بدهید.");
    }
  };

  const nextSpread = () => {
    if (status !== "recording" || spreadIndex >= spreads.length - 1) return;
    const target = spreadIndex + 1;
    const spread = spreads[target];
    const timeSec = Number(currentElapsed().toFixed(2));
    cueRef.current = [
      ...cueRef.current.filter((cue) => cue.spreadId !== spread.id),
      { spreadId: spread.id, spreadIndex: target, timeSec },
    ].sort((first, second) => first.spreadIndex - second.spreadIndex);
    setSpreadIndex(target);
  };

  const pause = () => {
    const recorder = recorderRef.current;
    if (!recorder || status !== "recording") return;
    accumulatedRef.current = currentElapsed();
    recorder.pause();
    setStatus("paused");
  };

  const resume = () => {
    const recorder = recorderRef.current;
    if (!recorder || status !== "paused") return;
    startedAtRef.current = performance.now();
    recorder.resume();
    setStatus("recording");
  };

  const stop = () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    finalElapsedRef.current = Number(currentElapsed().toFixed(2));
    accumulatedRef.current = finalElapsedRef.current;
    setStatus("done");
    recorder.stop();
  };

  useEffect(() => {
    if (status !== "recording") return;
    let frame = 0;
    const tick = () => {
      setElapsed(currentElapsed());
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
    // The timer deliberately follows state plus mutable clock refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  useEffect(
    () => () => {
      if (recorderRef.current?.state === "recording") recorderRef.current.stop();
      streamRef.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  if (status === "idle") {
    return (
      <div className="flex min-h-72 flex-col items-center justify-center gap-5 rounded-[22px] bg-cream/45 p-5 text-center">
        {error ? <Banner>{error}</Banner> : null}
        <div>
          <p className="text-[17px] font-extrabold text-ink">آمادهٔ ضبط هستید؟</p>
          <p className="mt-1 text-[13px] leading-6 text-muted-2">
            شروع را بزنید و هنگام رسیدن به هر ورق، «ورق بعد» را لمس کنید.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void start()}
          disabled={spreads.length === 0}
          className="hcta grid h-24 w-24 place-items-center rounded-full text-white transition active:scale-95 disabled:opacity-45"
          aria-label={t.recordNewAudio}
        >
          <span className="h-8 w-8 rounded-full bg-white" />
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(280px,1fr)_minmax(220px,.8fr)] lg:items-center">
      <div>
        <div className="mb-3 flex items-center justify-between">
          <span className="fa-num rounded-pill bg-fill-2 px-3 py-1.5 text-[13px] font-bold text-ink">
            ورق <Num>{spreadIndex + 1}</Num> از <Num>{spreads.length}</Num>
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
        <BookSpreadView spread={spreads[spreadIndex] ?? null} announce={false} />
      </div>

      <div className="flex flex-col gap-3 rounded-[20px] bg-cream/45 p-3 sm:p-4">
        <p className="text-[13px] leading-6 text-muted-2">
          وقتی خواندن هر دو صفحهٔ این ورق تمام شد، دکمهٔ بزرگ را بزنید تا زمان ورق‌خوردن ثبت شود.
        </p>
        <button
          type="button"
          onClick={nextSpread}
          disabled={spreadIndex >= spreads.length - 1 || status !== "recording"}
          className="hcta flex min-h-20 w-full items-center justify-center gap-3 rounded-[20px] px-4 text-[19px] font-extrabold disabled:opacity-45"
        >
          {spreadIndex >= spreads.length - 1 ? "ورق آخر" : "ورق بعد"}
          <ArrowLeft className="h-7 w-7" />
        </button>
        <div className="grid grid-cols-2 gap-3 pt-1">
          {status === "recording" ? (
            <button
              type="button"
              onClick={pause}
              className="flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-fill-2 px-3 font-bold text-ink"
            >
              <Pause className="h-5 w-5" /> {t.pause}
            </button>
          ) : (
            <button
              type="button"
              onClick={resume}
              disabled={status === "done"}
              className="flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-fill-2 px-3 font-bold text-ink disabled:opacity-45"
            >
              <Play className="h-5 w-5" /> {t.resume}
            </button>
          )}
          <button
            type="button"
            onClick={stop}
            disabled={status === "done"}
            className="flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-danger-text px-3 font-bold text-white disabled:opacity-45"
          >
            <Square className="h-5 w-5" fill="currentColor" /> {t.stop}
          </button>
        </div>
      </div>
    </div>
  );
}
