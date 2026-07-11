"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Pause, Check } from "lucide-react";
import { clsx } from "clsx";
import { CTAButton } from "./ui";
import { Num } from "./forms";
import { formatDuration, toFa } from "@/lib/persian";
import { t } from "@/lib/strings";
import type { PageDTO, SyncPointDTO } from "@/lib/types";

/**
 * Timestamp editor (B5 step ۵ / standalone «زمان صفحه‌ها»). Scrub the audio and stamp each page.
 * Current page fills the middle; a horizontal RTL thumbnail rail (page ۱ at the right) shows
 * stamped pages with a ✓. LTR scrub bar. Gaps are allowed but the parent can see what's missing.
 */
export function TimestampEditor({
  pages,
  audioUrl,
  duration,
  value,
  onChange,
}: {
  pages: PageDTO[];
  audioUrl: string;
  duration: number;
  value: SyncPointDTO[];
  onChange: (points: SyncPointDTO[]) => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [selected, setSelected] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);

  const stampMap = useMemo(() => {
    const m = new Map<number, number>();
    value.forEach((sp) => m.set(sp.pageIndex, sp.timeSec));
    return m;
  }, [value]);

  // Stop and release the lazily-created audio element on unmount (e.g. after «ذخیره» navigates
  // away) so a detached element doesn't keep playing in the background.
  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      audioRef.current = null;
    };
  }, []);

  const ensureAudio = () => {
    if (!audioRef.current) {
      const el = new Audio(audioUrl);
      el.ontimeupdate = () => setTime(el.currentTime);
      el.onplay = () => setPlaying(true);
      el.onpause = () => setPlaying(false);
      el.onended = () => setPlaying(false);
      audioRef.current = el;
    }
    return audioRef.current;
  };

  const togglePlay = () => {
    const el = ensureAudio();
    if (playing) el.pause();
    else void el.play();
  };

  const seek = (v: number) => {
    const el = ensureAudio();
    el.currentTime = v;
    setTime(v);
  };

  const stampCurrent = () => {
    const next = value.filter((sp) => sp.pageIndex !== selected);
    next.push({ pageIndex: selected, timeSec: Number(time.toFixed(2)) });
    next.sort((a, b) => a.pageIndex - b.pageIndex);
    onChange(next);
    // Auto-advance to the next unstamped page for a smooth flow.
    if (selected < pages.length - 1) setSelected(selected + 1);
  };

  const current = pages[selected];
  const stampedCount = value.length;

  return (
    <div className="flex flex-col gap-4">
      {/* current page */}
      <div className="relative mx-auto aspect-[3/4] w-40 overflow-hidden rounded-[16px] bg-fill-2 shadow-card">
        {current && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={current.imageUrl} alt="" className="h-full w-full object-cover" />
        )}
        <span className="fa-num absolute bottom-2 right-2 rounded-pill bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white">
          {t.pageLabel(toFa(selected + 1))} ({t.currentPage})
        </span>
      </div>

      {/* RTL thumbnail rail — page ۱ at the right */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {pages.map((page, i) => {
          const stamped = stampMap.has(i);
          return (
            <button
              key={page.id}
              onClick={() => setSelected(i)}
              className={clsx(
                "relative aspect-[3/4] w-12 shrink-0 overflow-hidden rounded-[10px] bg-fill-2 transition",
                selected === i ? "ring-2 ring-accent-2 ring-offset-1" : stamped ? "opacity-100" : "opacity-55",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={page.imageUrl} alt="" className="h-full w-full object-cover" />
              {stamped && (
                <span className="absolute right-0.5 top-0.5 grid h-4 w-4 place-items-center rounded-full bg-green-600 text-white">
                  <Check className="h-2.5 w-2.5" />
                </span>
              )}
              <span className="fa-num absolute bottom-0 left-0 right-0 bg-black/45 text-center text-[9px] font-bold text-white">
                <Num>{i + 1}</Num>
              </span>
            </button>
          );
        })}
      </div>

      {/* LTR scrub bar + play */}
      <div dir="ltr" className="flex items-center gap-3">
        <button
          onClick={togglePlay}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-accent-2 text-white active:scale-95"
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(duration, 0.1)}
          step={0.05}
          value={Math.min(time, duration)}
          onChange={(e) => seek(Number(e.target.value))}
          className="seek flex-1"
          style={{
            background: `linear-gradient(to right, var(--color-accent-2) ${
              (Math.min(time, duration) / Math.max(duration, 0.1)) * 100
            }%, var(--color-fill-3) ${(Math.min(time, duration) / Math.max(duration, 0.1)) * 100}%)`,
          }}
        />
        <span className="fa-num w-11 shrink-0 text-[13px] font-bold text-muted-2">
          {formatDuration(time)}
        </span>
      </div>

      <div className="flex items-center justify-between text-[13px] text-muted-2">
        <span>
          <Num>{stampedCount}</Num> / <Num>{pages.length}</Num> {t.page}
        </span>
        {stampMap.has(selected) && (
          <span className="fa-num text-accent-2">
            {t.pageLabel(toFa(selected + 1))}: {formatDuration(stampMap.get(selected)!)}
          </span>
        )}
      </div>

      <CTAButton onClick={stampCurrent}>{t.setTimeForPage}</CTAButton>
    </div>
  );
}
