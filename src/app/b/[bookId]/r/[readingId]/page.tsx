"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Play, Pause, RotateCcw, Star } from "lucide-react";
import { Screen, Loading, Avatar, BackButton, CTAButton, SecondaryButton } from "@/components/ui";
import { useBook, useReading } from "@/lib/hooks";
import { formatDuration, formatPageCounter, toFa } from "@/lib/persian";
import { t } from "@/lib/strings";

const SPEEDS = [1, 1.25, 1.5, 0.75];

/**
 * A4 · Player — the hero screen. Page image fills the middle; auto-advances at each sync point;
 * swipe LEFT advances (RTL book direction). Seek bar is the LTR exception (elapsed left, total
 * right). Play/transport glyphs are not mirrored.
 */
export default function PlayerPage({
  params,
}: {
  params: Promise<{ bookId: string; readingId: string }>;
}) {
  const { bookId, readingId } = use(params);
  const router = useRouter();
  const { data: book } = useBook(bookId);
  const { data: reading } = useReading(readingId);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [finished, setFinished] = useState(false);

  const pages = book?.pages ?? [];
  const totalPages = pages.length;
  const syncPoints = useMemo(
    () => (reading?.syncPoints ?? []).slice().sort((a, b) => a.timeSec - b.timeSec),
    [reading],
  );

  // Which page should be visible for a given playback time (last sync point at/under time).
  const pageForTime = useCallback(
    (time: number): number => {
      let idx = 0;
      for (const sp of syncPoints) {
        if (sp.timeSec <= time + 0.02 && sp.pageIndex < totalPages) idx = sp.pageIndex;
        else if (sp.timeSec > time) break;
      }
      return Math.min(idx, Math.max(0, totalPages - 1));
    },
    [syncPoints, totalPages],
  );

  // The last page the audio timeline auto-selected. We only auto-advance when playback crosses to
  // a NEW sync boundary — so a manual swipe onto an unstamped page (gaps are allowed) sticks
  // instead of snapping back on the next timeupdate.
  const lastAutoPageRef = useRef(0);

  // Playback time → page auto-advance.
  const onTimeUpdate = () => {
    const el = audioRef.current;
    if (!el) return;
    setCurrentTime(el.currentTime);
    const next = pageForTime(el.currentTime);
    if (next !== lastAutoPageRef.current) {
      lastAutoPageRef.current = next;
      setPageIndex(next);
    }
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      if (finished) {
        el.currentTime = 0;
        lastAutoPageRef.current = 0;
        setFinished(false);
      }
      void el.play();
    }
  };

  const replay = () => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = 0;
    lastAutoPageRef.current = 0;
    setFinished(false);
    void el.play();
  };

  const cycleSpeed = () => {
    const next = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(next);
    if (audioRef.current) audioRef.current.playbackRate = SPEEDS[next];
  };

  const seek = (value: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = value;
    setCurrentTime(value);
    const page = pageForTime(value);
    lastAutoPageRef.current = page;
    setPageIndex(page);
  };

  // Jump audio to a page's sync point (manual swipe). Falls back to current time if unstamped.
  const goToPage = useCallback(
    (target: number) => {
      const clamped = Math.max(0, Math.min(totalPages - 1, target));
      setPageIndex(clamped);
      const sp = syncPoints.find((s) => s.pageIndex === clamped);
      if (sp && audioRef.current) {
        audioRef.current.currentTime = sp.timeSec;
        setCurrentTime(sp.timeSec);
        // Stamped target: this is the new auto baseline so playback won't fight the jump.
        lastAutoPageRef.current = clamped;
      }
      // Unstamped target: leave the auto baseline alone so the page sticks until the audio
      // naturally crosses the next sync boundary.
    },
    [syncPoints, totalPages],
  );

  // Touch swipe: LEFT → next page (forward), RIGHT → previous (RTL book direction).
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart.current) return;
    const dx = e.changedTouches[0].clientX - touchStart.current.x;
    const dy = e.changedTouches[0].clientY - touchStart.current.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0) goToPage(pageIndex + 1);
      else goToPage(pageIndex - 1);
    }
    touchStart.current = null;
  };

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = SPEEDS[speedIdx];
  }, [speedIdx, reading]);

  if (!book || !reading) {
    return (
      <Screen mode="dark">
        <Loading />
      </Screen>
    );
  }

  const currentPage = pages[pageIndex];

  return (
    <Screen mode="dark">
      <audio
        ref={audioRef}
        src={reading.audioUrl}
        onTimeUpdate={onTimeUpdate}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || reading.durationSec)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setFinished(true);
        }}
      />

      {finished ? (
        <FinishedView onReplay={replay} onOtherBooks={() => router.push(`/g/${book.groupId}`)} />
      ) : (
        <>
          {/* Header: back (right), page-count chip (center), reader avatar (left). */}
          <header className="flex items-center justify-between px-4 pb-2 pt-5">
            <BackButton href={`/b/${bookId}`} />
            <span className="rounded-pill bg-white/12 px-4 py-1.5 text-[15px] font-bold text-white">
              {totalPages > 0 ? formatPageCounter(pageIndex + 1, totalPages) : "—"}
            </span>
            <Avatar src={reading.readerPhotoUrl} name={reading.readerName} size={40} />
          </header>

          {/* Page image fills the middle, edge to edge. */}
          <div
            className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-2"
            onTouchStart={onTouchStart}
            onTouchEnd={onTouchEnd}
          >
            {currentPage ? (
              <div className="relative h-full w-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={currentPage.imageUrl}
                  alt={`${t.pageLabel(toFa(pageIndex + 1))}`}
                  className="absolute inset-0 h-full w-full rounded-[22px] object-contain"
                  draggable={false}
                />
                <span className="fa-num absolute bottom-3 right-3 rounded-pill bg-black/45 px-3 py-1 text-[12px] font-bold text-white">
                  {t.pageLabel(toFa(pageIndex + 1))}
                </span>
              </div>
            ) : (
              <p className="text-white/60">{t.emptyNoBooks}</p>
            )}
          </div>

          <PlayerControls
            currentTime={currentTime}
            duration={duration || reading.durationSec}
            playing={playing}
            speed={SPEEDS[speedIdx]}
            onSeek={seek}
            onTogglePlay={togglePlay}
            onReplay={replay}
            onCycleSpeed={cycleSpeed}
          />
        </>
      )}
    </Screen>
  );
}

function PlayerControls({
  currentTime,
  duration,
  playing,
  speed,
  onSeek,
  onTogglePlay,
  onReplay,
  onCycleSpeed,
}: {
  currentTime: number;
  duration: number;
  playing: boolean;
  speed: number;
  onSeek: (v: number) => void;
  onTogglePlay: () => void;
  onReplay: () => void;
  onCycleSpeed: () => void;
}) {
  return (
    <div className="px-6 pb-8 pt-2">
      {/* LTR seek bar — elapsed on the LEFT, total on the RIGHT, fills left→right. */}
      <div className="ltr mb-1 flex items-center gap-3">
        <span className="fa-num w-11 text-[13px] font-bold text-white/80">
          {formatDuration(currentTime)}
        </span>
        <input
          type="range"
          min={0}
          max={Math.max(duration, 0.1)}
          step={0.1}
          value={Math.min(currentTime, duration)}
          onChange={(e) => onSeek(Number(e.target.value))}
          className="seek flex-1"
          style={{
            background: `linear-gradient(to right, var(--color-accent-2) ${
              (Math.min(currentTime, duration) / Math.max(duration, 0.1)) * 100
            }%, rgba(255,255,255,0.2) ${
              (Math.min(currentTime, duration) / Math.max(duration, 0.1)) * 100
            }%)`,
          }}
        />
        <span className="fa-num w-11 text-right text-[13px] font-bold text-white/80">
          {formatDuration(duration)}
        </span>
      </div>

      {/* Transport: speed chip (right), big play (center), replay (left). Not mirrored. */}
      <div className="mt-5 flex items-center justify-between">
        <button
          onClick={onCycleSpeed}
          className="fa-num grid h-12 w-12 place-items-center rounded-full bg-white/12 text-[15px] font-bold text-white active:scale-95"
          aria-label="سرعت پخش"
        >
          {toFa(speed)}×
        </button>

        <button
          onClick={onTogglePlay}
          className="hcta grid h-[76px] w-[76px] place-items-center rounded-full active:scale-95"
          aria-label={playing ? t.pause : t.appTitle}
        >
          {playing ? (
            <Pause className="h-9 w-9" fill="currentColor" />
          ) : (
            <Play className="h-9 w-9 translate-x-0.5" fill="currentColor" />
          )}
        </button>

        <button
          onClick={onReplay}
          className="grid h-12 w-12 place-items-center rounded-full bg-white/12 text-white active:scale-95"
          aria-label={t.readAgain}
        >
          <RotateCcw className="h-6 w-6" />
        </button>
      </div>
      <p className="mt-4 text-center text-[12px] text-white/40">{t.swipeToTurn}</p>
    </div>
  );
}

/** «پایان» celebration (A4 finished). No autoplay-next in v1. */
function FinishedView({ onReplay, onOtherBooks }: { onReplay: () => void; onOtherBooks: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
      <div className="mb-6 flex gap-2 text-accent">
        {[0, 1, 2, 3, 4].map((i) => (
          <Star key={i} className="h-5 w-5" fill="currentColor" style={{ opacity: i === 2 ? 1 : 0.5 }} />
        ))}
      </div>
      <div className="mb-6 grid h-32 w-32 place-items-center rounded-full bg-white/10">
        <div className="hcta grid h-24 w-24 place-items-center rounded-full">
          <Star className="h-12 w-12 text-white" fill="currentColor" />
        </div>
      </div>
      <h1 className="mb-8 font-display text-5xl font-extrabold text-white">{t.theEnd}</h1>
      <div className="flex w-full max-w-[260px] flex-col gap-3">
        <CTAButton onClick={onReplay}>
          <RotateCcw className="h-5 w-5" />
          {t.readAgain}
        </CTAButton>
        <SecondaryButton onClick={onOtherBooks} className="border-white/25 bg-transparent text-white">
          {t.otherBooks}
        </SecondaryButton>
      </div>
    </div>
  );
}
