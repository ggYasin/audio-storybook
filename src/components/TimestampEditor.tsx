"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { clsx } from "clsx";
import { CTAButton } from "@/components/ui";
import { BookSpreadView } from "@/components/BookSpreadView";
import { Num } from "@/components/forms";
import { formatDuration, toFa } from "@/lib/persian";
import { t } from "@/lib/strings";
import type { ChildSpread } from "@/lib/childBook";
import type { SpreadCueDTO } from "@/lib/types";

/** Parent timing studio: one cue for each visible spread, matching child playback exactly. */
export function TimestampEditor({
  spreads,
  audioUrl,
  duration,
  value,
  onChange,
  suggestedSpreadIds = [],
  onSuggestedSpreadReviewed,
}: {
  spreads: ChildSpread[];
  audioUrl: string;
  duration: number;
  value: SpreadCueDTO[];
  onChange: (points: SpreadCueDTO[]) => void;
  suggestedSpreadIds?: string[];
  onSuggestedSpreadReviewed?: (spreadId: string) => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [selected, setSelected] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const cueMap = useMemo(
    () => new Map(value.map((cue) => [cue.spreadId, cue.timeSec])),
    [value],
  );
  const suggestedIds = useMemo(() => new Set(suggestedSpreadIds), [suggestedSpreadIds]);

  useEffect(
    () => () => {
      audioRef.current?.pause();
      audioRef.current = null;
    },
    [],
  );

  const ensureAudio = () => {
    if (!audioRef.current) {
      const audio = new Audio(audioUrl);
      audio.ontimeupdate = () => setTime(audio.currentTime);
      audio.onplay = () => setPlaying(true);
      audio.onpause = () => setPlaying(false);
      audio.onended = () => setPlaying(false);
      audioRef.current = audio;
    }
    return audioRef.current;
  };

  const togglePlay = () => {
    const audio = ensureAudio();
    if (playing) audio.pause();
    else void audio.play();
  };

  const seek = (nextTime: number) => {
    const safeTime = Math.max(0, Math.min(duration, nextTime));
    const audio = ensureAudio();
    audio.currentTime = safeTime;
    setTime(safeTime);
  };

  const selectSpread = (index: number) => {
    const safeIndex = Math.max(0, Math.min(spreads.length - 1, index));
    const spread = spreads[safeIndex];
    setSelected(safeIndex);
    if (!spread) return;
    const existing = cueMap.get(spread.id);
    if (existing !== undefined) seek(existing);
  };

  const stampCurrent = () => {
    const spread = spreads[selected];
    if (!spread) return;
    const timeSec = selected === 0 ? 0 : Number(time.toFixed(2));
    const next = value.filter((cue) => cue.spreadId !== spread.id);
    next.push({ spreadId: spread.id, spreadIndex: selected, timeSec });
    next.sort((first, second) => first.spreadIndex - second.spreadIndex);
    onChange(next);
    onSuggestedSpreadReviewed?.(spread.id);
    if (selected < spreads.length - 1) setSelected(selected + 1);
  };

  const current = spreads[selected];
  const currentCue = current ? cueMap.get(current.id) : undefined;
  const currentIsSuggested = current ? suggestedIds.has(current.id) : false;
  const orderedTimes = spreads
    .map((spread) => cueMap.get(spread.id))
    .filter((entry): entry is number => entry !== undefined);
  const strictlyIncreasing = orderedTimes.every(
    (entry, index) => index === 0 || entry > orderedTimes[index - 1],
  );
  const complete = value.length === spreads.length && strictlyIncreasing;
  const progress = (Math.min(time, duration) / Math.max(duration, 0.1)) * 100;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(300px,.9fr)_minmax(0,1.1fr)] lg:items-start">
      <div className="rounded-[22px] bg-cream/45 p-3 sm:p-4">
        <BookSpreadView spread={current ?? null} announce={false} />
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => selectSpread(selected - 1)}
            disabled={selected === 0}
            className="flex min-h-11 items-center justify-center gap-1 rounded-[13px] bg-surface px-2 text-[13px] font-bold text-ink shadow-soft disabled:opacity-35"
          >
            <ChevronRight className="h-5 w-5" />
            ورق قبل
          </button>
          <button
            type="button"
            onClick={() => selectSpread(selected + 1)}
            disabled={selected === spreads.length - 1}
            className="flex min-h-11 items-center justify-center gap-1 rounded-[13px] bg-surface px-2 text-[13px] font-bold text-ink shadow-soft disabled:opacity-35"
          >
            ورق بعد
            <ChevronLeft className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-4 rounded-[22px] bg-surface p-4 shadow-soft sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-[18px] font-extrabold text-ink">
              زمان ورق <Num>{selected + 1}</Num>
            </h3>
            <p className="mt-1 text-[13px] leading-6 text-muted-2">
              صدا را به لحظهٔ دیده‌شدن این دو صفحه ببرید و زمان را ثبت کنید.
            </p>
          </div>
          <span
            className={clsx(
              "fa-num rounded-pill px-3 py-1.5 text-[12px] font-bold",
              currentCue === undefined
                ? "bg-fill-2 text-muted"
                : currentIsSuggested
                  ? "bg-amber-100 text-amber-800"
                  : "bg-emerald-100 text-emerald-700",
            )}
          >
            {currentCue === undefined
              ? "هنوز ثبت نشده"
              : currentIsSuggested
                ? `پیشنهادی · ${formatDuration(currentCue)}`
                : formatDuration(currentCue)}
          </span>
        </div>

        {currentIsSuggested ? (
          <div className="flex items-start gap-2 rounded-[14px] border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12px] font-bold leading-6 text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            این زمان از چیدمان قبلی پیشنهاد شده است. صدا را بررسی کنید و «ثبت زمان این ورق» را بزنید.
          </div>
        ) : null}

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
              onChange={(event) => seek(Number(event.target.value))}
              className="seek min-w-0 flex-1"
              style={{
                background: `linear-gradient(to right, var(--color-accent-2) ${progress}%, var(--color-fill-3) ${progress}%)`,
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
                disabled={selected === 0}
                className="fa-num min-h-10 rounded-[11px] bg-surface px-1 text-[12px] font-bold text-tag-text shadow-soft disabled:opacity-40"
                aria-label={`${delta > 0 ? "جلو" : "عقب"} ${Math.abs(delta)} ثانیه`}
              >
                {delta > 0 ? "+" : "−"}
                {toFa(Math.abs(delta))}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-2">
          <span>
            <Num>{value.length}</Num> از <Num>{spreads.length}</Num> ورق
          </span>
          <span className={strictlyIncreasing ? "text-muted-2" : "font-bold text-danger-text"}>
            {complete
              ? "همهٔ ورق‌ها آمادهٔ انتشارند"
              : strictlyIncreasing
                ? "ورق‌های ثبت‌نشده در نوار پایین کم‌رنگ‌اند"
                : "زمان‌ها باید به ترتیب جلو بروند"}
          </span>
        </div>
        <CTAButton onClick={stampCurrent} disabled={!current}>
          {selected === 0 ? "ثبت شروع داستان روی صفر" : "ثبت زمان این ورق"}
        </CTAButton>
      </div>

      <div className="no-scrollbar flex gap-2 overflow-x-auto rounded-[18px] bg-fill-2/55 p-3 lg:col-span-2">
        {spreads.map((spread, index) => {
          const stamped = cueMap.has(spread.id);
          const suggested = suggestedIds.has(spread.id);
          return (
            <button
              type="button"
              key={spread.id}
              onClick={() => selectSpread(index)}
              aria-label={`ورق ${toFa(index + 1)}`}
              aria-pressed={selected === index}
              className={clsx(
                "relative aspect-[2/1] w-28 shrink-0 overflow-hidden rounded-[11px] bg-fill-2 transition sm:w-36",
                selected === index
                  ? "ring-3 ring-accent-2 ring-offset-2"
                  : suggested
                    ? "opacity-100 ring-2 ring-amber-400"
                    : stamped
                    ? "opacity-100"
                    : "opacity-45",
              )}
            >
              <BookSpreadView spread={spread} announce={false} className="h-full! w-full!" />
              {suggested ? (
                <span
                  title="زمان پیشنهادی؛ نیازمند بازبینی"
                  className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-amber-500 text-white"
                >
                  <AlertTriangle className="h-3 w-3" />
                </span>
              ) : stamped ? (
                <span className="absolute right-1 top-1 grid h-5 w-5 place-items-center rounded-full bg-emerald-600 text-white">
                  <Check className="h-3 w-3" />
                </span>
              ) : null}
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
