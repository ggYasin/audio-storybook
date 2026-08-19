"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react";
import { Screen, Loading } from "@/components/ui";
import { PageTurnBook } from "@/components/BookSpreadView";
import { Avatar, BackButton } from "@/components/ui";
import { useBook, useReading } from "@/lib/hooks";
import { compileChildSpreads, compileSpreadCues, spreadIndexForTime } from "@/lib/childBook";
import { formatDuration } from "@/lib/persian";
import { Num } from "@/components/forms";

export default function ParentBookPreview({
  params,
}: {
  params: Promise<{ bookId: string }>;
}) {
  const { bookId } = use(params);
  const { data: book } = useBook(bookId);
  const [readingId, setReadingId] = useState<string | undefined>(undefined);
  const { data: reading } = useReading(readingId ?? "");
  const spreads = useMemo(() => (book ? compileChildSpreads(book) : []), [book]);
  const cues = useMemo(
    () => (book && reading ? compileSpreadCues(reading, spreads, book.pageMode) : []),
    [book, reading, spreads],
  );
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const resumeAfterTurnRef = useRef(false);
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);

  useEffect(() => {
    if (!readingId && book?.readings[0]) setReadingId(book.readings[0].id);
  }, [book?.readings, readingId]);

  useEffect(() => {
    setSpreadIndex(0);
    setTime(0);
    setPlaying(false);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
  }, [readingId]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const update = () => {
      setTime(audio.currentTime);
      setSpreadIndex(spreadIndexForTime(audio.currentTime, cues, spreads.length));
    };
    const play = () => setPlaying(true);
    const pause = () => setPlaying(false);
    audio.addEventListener("timeupdate", update);
    audio.addEventListener("seeked", update);
    audio.addEventListener("play", play);
    audio.addEventListener("pause", pause);
    audio.addEventListener("ended", pause);
    return () => {
      audio.removeEventListener("timeupdate", update);
      audio.removeEventListener("seeked", update);
      audio.removeEventListener("play", play);
      audio.removeEventListener("pause", pause);
      audio.removeEventListener("ended", pause);
    };
  }, [cues, reading?.audioUrl, spreads.length]);

  if (!book) {
    return (
      <Screen mode="dark">
        <Loading />
      </Screen>
    );
  }

  const seekToSpread = (index: number) => {
    const safe = Math.max(0, Math.min(spreads.length - 1, index));
    setSpreadIndex(safe);
    const cue = cues.find((entry) => entry.spreadIndex === safe);
    if (audioRef.current && cue) {
      audioRef.current.currentTime = cue.timeSec;
      setTime(cue.timeSec);
    }
  };

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play();
    else audio.pause();
  };

  const progress = (time / Math.max(reading?.durationSec ?? 0.1, 0.1)) * 100;

  return (
    <Screen mode="dark" className="parent-child-preview bg-[#1d192b] text-white">
      <header className="relative z-30 flex min-h-16 items-center gap-3 px-[max(1rem,env(safe-area-inset-left))] py-2">
        <BackButton href={`/parent/b/${bookId}`} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[16px] font-extrabold">پیش‌نمایش واقعی «{book.name}»</h1>
          <p className="text-[11px] text-white/55">همان چیدمان، حرکت و زمان‌بندی حالت کودک</p>
        </div>
        {book.readings.length > 1 ? (
          <label className="flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-[12px] font-bold">
            راوی
            <select
              value={readingId}
              onChange={(event) => setReadingId(event.target.value)}
              className="min-h-9 rounded-full bg-[#2d2940] px-2 text-white"
            >
              {book.readings.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.readerName}
                </option>
              ))}
            </select>
          </label>
        ) : reading ? (
          <div className="flex items-center gap-2 text-[12px] font-bold text-white/80">
            <Avatar src={reading.readerPhotoUrl} name={reading.readerName} size={38} />
            {reading.readerName}
          </div>
        ) : null}
      </header>

      <main className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-3 pb-20 sm:px-8">
        {spreads.length ? (
          <PageTurnBook
            spreads={spreads}
            spreadIndex={spreadIndex}
            onInteractionStart={() => {
              resumeAfterTurnRef.current = Boolean(audioRef.current && !audioRef.current.paused);
              audioRef.current?.pause();
            }}
            onSettled={() => {
              if (resumeAfterTurnRef.current) void audioRef.current?.play();
              resumeAfterTurnRef.current = false;
            }}
            onSpreadChange={seekToSpread}
            className="h-full w-full max-w-[min(92vw,1200px)]"
          />
        ) : (
          <div className="rounded-[22px] bg-white/10 px-8 py-6 text-center text-white/70">
            هنوز ورقی برای پیش‌نمایش وجود ندارد.
          </div>
        )}
      </main>

      {reading ? (
        <audio ref={audioRef} src={reading.audioUrl} preload="metadata" />
      ) : null}

      <div className="absolute inset-x-0 bottom-0 z-30 px-[max(1rem,env(safe-area-inset-left))] pb-[max(.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-4xl items-center gap-2 rounded-[20px] bg-[#2a263b]/95 p-2 shadow-2xl backdrop-blur-xl sm:gap-3 sm:px-3">
          <button
            type="button"
            onClick={() => seekToSpread(spreadIndex - 1)}
            disabled={spreadIndex === 0}
            aria-label="ورق قبل"
            className="grid h-12 w-12 place-items-center rounded-full bg-white/10 disabled:opacity-30"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={toggle}
            disabled={!reading}
            aria-label={playing ? "مکث" : "پخش"}
            className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-accent-2 text-white disabled:opacity-40"
          >
            {playing ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6" />}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!audioRef.current) return;
              audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 10);
            }}
            disabled={!reading}
            aria-label="ده ثانیه عقب"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white/10 disabled:opacity-30"
          >
            <RotateCcw className="h-5 w-5" />
          </button>
          <div dir="ltr" className="flex min-w-0 flex-1 items-center gap-2">
            <span className="fa-num w-10 text-center text-[11px] text-white/65">{formatDuration(time)}</span>
            <input
              type="range"
              min={0}
              max={Math.max(reading?.durationSec ?? 0, 0.1)}
              value={Math.min(time, reading?.durationSec ?? 0)}
              step={0.05}
              disabled={!reading}
              onChange={(event) => {
                if (!audioRef.current) return;
                const next = Number(event.target.value);
                audioRef.current.currentTime = next;
                setTime(next);
                setSpreadIndex(spreadIndexForTime(next, cues, spreads.length));
              }}
              className="seek min-w-0 flex-1"
              style={{
                background: `linear-gradient(to right, var(--color-accent-2) ${progress}%, rgba(255,255,255,.18) ${progress}%)`,
              }}
            />
            <span className="fa-num w-10 text-center text-[11px] text-white/65">
              {formatDuration(reading?.durationSec ?? 0)}
            </span>
          </div>
          <span className="hidden min-w-20 text-center text-[12px] font-bold text-white/75 sm:inline">
            ورق <Num>{spreadIndex + 1}</Num>/<Num>{spreads.length}</Num>
          </span>
          <button
            type="button"
            onClick={() => seekToSpread(spreadIndex + 1)}
            disabled={spreadIndex >= spreads.length - 1}
            aria-label="ورق بعد"
            className="grid h-12 w-12 place-items-center rounded-full bg-white/10 disabled:opacity-30"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        </div>
      </div>
    </Screen>
  );
}
