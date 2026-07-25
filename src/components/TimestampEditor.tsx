"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { clsx } from "clsx";
import { CTAButton } from "./ui";
import { Num } from "./forms";
import { formatDuration, toFa } from "@/lib/persian";
import { t } from "@/lib/strings";
import type { PageDTO, SyncPointDTO } from "@/lib/types";

/** Page preview and audio timeline share a two-pane workspace on tablets. */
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
    const map = new Map<number, number>();
    value.forEach((point) => map.set(point.pageIndex, point.timeSec));
    return map;
  }, [value]);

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

  const seek = (nextTime: number) => {
    const safeTime = Math.max(0, Math.min(duration, nextTime));
    const el = ensureAudio();
    el.currentTime = safeTime;
    setTime(safeTime);
  };

  const selectPage = (index: number) => {
    const safeIndex = Math.max(0, Math.min(pages.length - 1, index));
    setSelected(safeIndex);
    const existing = stampMap.get(safeIndex);
    if (existing !== undefined) seek(existing);
  };

  const stampCurrent = () => {
    const next = value.filter((point) => point.pageIndex !== selected);
    next.push({ pageIndex: selected, timeSec: Number(time.toFixed(2)) });
    next.sort((a, b) => a.pageIndex - b.pageIndex);
    onChange(next);
    if (selected < pages.length - 1) setSelected(selected + 1);
  };

  const current = pages[selected];
  const stampedCount = value.length;
  const currentStamp = stampMap.get(selected);

  return (
    <div className="grid gap-5 md:grid-cols-[minmax(210px,0.7fr)_minmax(0,1.3fr)] md:items-start">
      <div className="rounded-[22px] bg-cream/45 p-3 sm:p-4">
        <div className="relative mx-auto aspect-[3/4] w-full max-w-[280px] overflow-hidden rounded-[18px] bg-fill-2 shadow-card">
          {current && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={current.imageUrl}
              alt={t.pageLabel(toFa(selected + 1))}
              className="h-full w-full object-cover"
            />
          )}
          <span className="fa-num absolute bottom-2 right-2 rounded-pill bg-black/60 px-2.5 py-1 text-[11px] font-bold text-white">
            {t.pageLabel(toFa(selected + 1))}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => selectPage(selected - 1)}
            disabled={selected === 0}
            className="flex min-h-11 items-center justify-center gap-1 rounded-[13px] bg-surface px-2 text-[13px] font-bold text-ink shadow-soft disabled:opacity-35"
          >
            <ChevronRight className="h-5 w-5" />
            صفحهٔ قبل
          </button>
          <button
            type="button"
            onClick={() => selectPage(selected + 1)}
            disabled={selected === pages.length - 1}
            className="flex min-h-11 items-center justify-center gap-1 rounded-[13px] bg-surface px-2 text-[13px] font-bold text-ink shadow-soft disabled:opacity-35"
          >
            صفحهٔ بعد
            <ChevronLeft className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-4 rounded-[22px] bg-surface p-4 shadow-soft sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-[18px] font-extrabold text-ink">
              زمان {t.pageLabel(toFa(selected + 1))}
            </h3>
            <p className="mt-1 text-[13px] leading-6 text-muted-2">
              صدا را به لحظهٔ شروع این صفحه ببرید و زمان را ثبت کنید.
            </p>
          </div>
          <span
            className={clsx(
              "fa-num rounded-pill px-3 py-1.5 text-[12px] font-bold",
              currentStamp === undefined ? "bg-fill-2 text-muted" : "bg-green-100 text-green-700",
            )}
          >
            {currentStamp === undefined ? "هنوز ثبت نشده" : formatDuration(currentStamp)}
          </span>
        </div>

        <div dir="ltr" className="rounded-[18px] bg-cream/55 p-3 sm:p-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? t.pause : t.preview}
              className="grid h-13 w-13 shrink-0 place-items-center rounded-full bg-accent-2 text-white shadow-cta transition active:scale-95"
            >
              {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
            </button>
            <input
              type="range"
              min={0}
              max={Math.max(duration, 0.1)}
              step={0.05}
              value={Math.min(time, duration)}
              aria-label="جابه‌جایی در صدا"
              onChange={(e) => seek(Number(e.target.value))}
              className="seek min-w-0 flex-1"
              style={{
                background: `linear-gradient(to right, var(--color-accent-2) ${
                  (Math.min(time, duration) / Math.max(duration, 0.1)) * 100
                }%, var(--color-fill-3) ${(Math.min(time, duration) / Math.max(duration, 0.1)) * 100}%)`,
              }}
            />
            <span className="fa-num w-12 shrink-0 text-left text-[13px] font-bold text-muted-2">
              {formatDuration(time)}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {[-1, -0.1, 0.1, 1].map((delta) => (
              <button
                type="button"
                key={delta}
                onClick={() => seek(time + delta)}
                className="fa-num min-h-10 rounded-[11px] bg-surface px-1 text-[12px] font-bold text-tag-text shadow-soft"
                aria-label={`${delta > 0 ? "جلو" : "عقب"} ${Math.abs(delta)} ثانیه`}
              >
                {delta > 0 ? "+" : "−"}
                {toFa(Math.abs(delta))}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between text-[13px] text-muted-2">
          <span>
            <Num>{stampedCount}</Num> از <Num>{pages.length}</Num> {t.page}
          </span>
          <span>{stampedCount === pages.length ? "همهٔ صفحه‌ها آماده‌اند" : "ثبت‌نشده‌ها در نوار پایین کم‌رنگ‌اند"}</span>
        </div>

        <CTAButton onClick={stampCurrent}>{t.setTimeForPage}</CTAButton>
      </div>

      <div className="no-scrollbar flex gap-2 overflow-x-auto rounded-[18px] bg-fill-2/55 p-3 md:col-span-2">
        {pages.map((page, index) => {
          const stamped = stampMap.has(index);
          return (
            <button
              type="button"
              key={page.id}
              onClick={() => selectPage(index)}
              aria-label={t.pageLabel(toFa(index + 1))}
              aria-pressed={selected === index}
              className={clsx(
                "relative aspect-[3/4] w-16 shrink-0 overflow-hidden rounded-[11px] bg-fill-2 transition sm:w-20",
                selected === index
                  ? "ring-3 ring-accent-2 ring-offset-2"
                  : stamped
                    ? "opacity-100"
                    : "opacity-45",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={page.imageUrl} alt="" className="h-full w-full object-cover" />
              {stamped && (
                <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-green-600 text-white">
                  <Check className="h-3 w-3" />
                </span>
              )}
              <span className="fa-num absolute inset-x-0 bottom-0 bg-black/55 py-0.5 text-center text-[10px] font-bold text-white">
                <Num>{index + 1}</Num>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
