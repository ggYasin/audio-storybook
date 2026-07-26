"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, Volume2 } from "lucide-react";
import { extractPeaks } from "@/lib/audio";
import { formatDuration } from "@/lib/persian";
import { t } from "@/lib/strings";

/**
 * Large tablet-friendly trim editor. The waveform stays LTR, while its readouts and actions live
 * in a clear RTL inspector. Handles support touch, mouse and keyboard arrows.
 */
export function TrimEditor({
  buffer,
  audioUrl,
  start,
  end,
  onChange,
}: {
  buffer: AudioBuffer;
  audioUrl: string;
  start: number;
  end: number;
  onChange: (start: number, end: number) => void;
}) {
  const peaks = useMemo(() => extractPeaks(buffer, 220), [buffer]);
  const duration = buffer.duration;
  const trackRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [dragging, setDragging] = useState<"start" | "end" | null>(null);

  const pct = (sec: number) => `${(sec / Math.max(duration, 0.001)) * 100}%`;

  const secAtClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    return ratio * duration;
  };

  const updateStart = (value: number) => onChange(Math.max(0, Math.min(value, end - 0.3)), end);
  const updateEnd = (value: number) => onChange(start, Math.min(duration, Math.max(value, start + 0.3)));

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    e.preventDefault();
    const sec = secAtClientX(e.clientX);
    if (dragging === "start") updateStart(sec);
    else updateEnd(sec);
  };

  const preview = () => {
    if (!audioRef.current) audioRef.current = new Audio(audioUrl);
    const el = audioRef.current;
    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }
    el.currentTime = start;
    void el.play();
    setPlaying(true);
    el.ontimeupdate = () => {
      if (el.currentTime >= end) {
        el.pause();
        setPlaying(false);
      }
    };
    el.onended = () => setPlaying(false);
  };

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_220px] lg:items-stretch">
      <div className="rounded-[22px] bg-surface p-3 shadow-soft sm:p-5">
        <div
          ref={trackRef}
          dir="ltr"
          className="relative h-36 w-full touch-none select-none overflow-hidden rounded-[18px] bg-fill-2 px-1 sm:h-44"
          onPointerMove={onPointerMove}
          onPointerUp={() => setDragging(null)}
          onPointerCancel={() => setDragging(null)}
        >
          <div className="flex h-full items-center gap-px">
            {peaks.map((p, i) => {
              const sec = (i / peaks.length) * duration;
              const active = sec >= start && sec <= end;
              return (
                <div
                  key={i}
                  className="flex-1 rounded-full"
                  style={{
                    height: `${Math.max(6, p * 100)}%`,
                    background: active ? "var(--color-accent-2)" : "var(--color-fill-3)",
                  }}
                />
              );
            })}
          </div>
          <div
            className="absolute inset-y-0 left-0 rounded-l-[18px] bg-black/12"
            style={{ width: pct(start) }}
          />
          <div
            className="absolute inset-y-0 right-0 rounded-r-[18px] bg-black/12"
            style={{ width: pct(duration - end) }}
          />
          <Handle
            label="دستگیرهٔ شروع"
            position={pct(start)}
            value={start}
            min={0}
            max={Math.max(0, end - 0.3)}
            onDown={(e) => {
              trackRef.current?.setPointerCapture(e.pointerId);
              setDragging("start");
            }}
            onNudge={(delta) => updateStart(start + delta)}
          />
          <Handle
            label="دستگیرهٔ پایان"
            position={pct(end)}
            value={end}
            min={Math.min(duration, start + 0.3)}
            max={duration}
            onDown={(e) => {
              trackRef.current?.setPointerCapture(e.pointerId);
              setDragging("end");
            }}
            onNudge={(delta) => updateEnd(end + delta)}
          />
        </div>
        <p className="mt-3 text-center text-[12px] leading-6 text-muted">
          دستگیره‌ها را بکشید؛ با کلیدهای جهت‌نما هم می‌توانید دقیق تنظیم کنید.
        </p>
      </div>

      <aside className="flex flex-col gap-3 rounded-[22px] bg-surface p-4 shadow-soft">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
          <TimeCard label={t.start} value={start} />
          <TimeCard label={t.end} value={end} />
        </div>
        <div className="rounded-[16px] bg-cream/60 p-3">
          <p className="text-[12px] font-bold text-muted-2">مدت انتخاب‌شده</p>
          <p className="fa-num mt-1 text-[22px] font-extrabold text-ink">{formatDuration(end - start)}</p>
        </div>
        <button
          type="button"
          onClick={preview}
          className="mt-auto flex min-h-13 w-full items-center justify-center gap-2 rounded-[16px] bg-fill-2 px-4 text-[14px] font-bold text-accent-2 transition active:scale-[0.98]"
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
          {playing ? t.pause : t.preview}
          {!playing && <Volume2 className="h-4 w-4" />}
        </button>
      </aside>
    </div>
  );
}

function TimeCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-[16px] bg-fill-2 p-3">
      <p className="text-[12px] font-bold text-muted-2">{label}</p>
      <p className="fa-num mt-1 text-[18px] font-extrabold text-ink">{formatDuration(value)}</p>
    </div>
  );
}

function Handle({
  label,
  position,
  value,
  min,
  max,
  onDown,
  onNudge,
}: {
  label: string;
  position: string;
  value: number;
  min: number;
  max: number;
  onDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  onNudge: (delta: number) => void;
}) {
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      onPointerDown={(e) => {
        e.preventDefault();
        onDown(e);
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 1 : 0.1;
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
          e.preventDefault();
          onNudge(-step);
        } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
          e.preventDefault();
          onNudge(step);
        }
      }}
      className="absolute top-0 z-10 flex h-full w-8 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center rounded focus-visible:outline-3 focus-visible:outline-accent-2"
      style={{ left: position }}
    >
      <div className="h-full w-1.5 rounded-full bg-accent-2" />
      <div className="absolute h-11 w-6 rounded-full border-2 border-white bg-accent-2 shadow-md" />
    </div>
  );
}
