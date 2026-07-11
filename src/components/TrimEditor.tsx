"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause } from "lucide-react";
import { extractPeaks } from "@/lib/audio";
import { formatDuration } from "@/lib/persian";
import { t } from "@/lib/strings";

/**
 * Trim editor (B5 step ۴ / standalone «برش صدا»). LTR waveform with two orange handles, a
 * start/end readout, and a preview button. Kept LTR to match the player.
 * Reports the chosen [start, end] window; the parent shifts sync points and re-encodes on save.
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
  const peaks = useMemo(() => extractPeaks(buffer, 180), [buffer]);
  const duration = buffer.duration;
  const trackRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [dragging, setDragging] = useState<"start" | "end" | null>(null);

  const pct = (sec: number) => `${(sec / duration) * 100}%`;

  const secAtClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const r = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    return ratio * duration;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const sec = secAtClientX(e.clientX);
    if (dragging === "start") onChange(Math.min(sec, end - 0.3), end);
    else onChange(start, Math.max(sec, start + 0.3));
  };

  const preview = () => {
    if (!audioRef.current) {
      audioRef.current = new Audio(audioUrl);
    }
    const el = audioRef.current;
    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }
    el.currentTime = start;
    void el.play();
    setPlaying(true);
    const tick = () => {
      if (el.currentTime >= end) {
        el.pause();
        setPlaying(false);
      }
    };
    el.ontimeupdate = tick;
    el.onended = () => setPlaying(false);
  };

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  return (
    <div className="flex flex-col items-center gap-5">
      {/* LTR waveform */}
      <div
        ref={trackRef}
        dir="ltr"
        className="relative h-28 w-full touch-none select-none rounded-[16px] bg-fill-2 px-1"
        onPointerMove={onPointerMove}
        onPointerUp={() => setDragging(null)}
        onPointerLeave={() => setDragging(null)}
      >
        {/* bars */}
        <div className="flex h-full items-center gap-[1px]">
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
        {/* dimmed regions outside the window */}
        <div className="absolute inset-y-0 left-0 rounded-l-[16px] bg-black/10" style={{ width: pct(start) }} />
        <div
          className="absolute inset-y-0 right-0 rounded-r-[16px] bg-black/10"
          style={{ width: pct(duration - end) }}
        />
        {/* handles */}
        <Handle position={pct(start)} onDown={() => setDragging("start")} />
        <Handle position={pct(end)} onDown={() => setDragging("end")} />
      </div>

      <div dir="ltr" className="flex w-full items-center justify-between px-1">
        <span className="fa-num text-[14px] font-bold text-ink">
          {t.start} {formatDuration(start)}
        </span>
        <button
          onClick={preview}
          className="flex items-center gap-1.5 rounded-pill bg-fill-2 px-4 py-2 text-[14px] font-bold text-accent-2"
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {t.preview}
        </button>
        <span className="fa-num text-[14px] font-bold text-ink">
          {t.end} {formatDuration(end)}
        </span>
      </div>
    </div>
  );
}

function Handle({ position, onDown }: { position: string; onDown: () => void }) {
  return (
    <div
      onPointerDown={onDown}
      className="absolute top-0 z-10 flex h-full cursor-ew-resize items-center"
      style={{ left: position, transform: "translateX(-50%)" }}
    >
      <div className="h-full w-1.5 rounded-full bg-accent-2" />
      <div className="absolute h-8 w-4 rounded-full border-2 border-white bg-accent-2 shadow-md" />
    </div>
  );
}
