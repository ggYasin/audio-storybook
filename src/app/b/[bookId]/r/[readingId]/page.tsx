"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Gauge,
  MoonStar,
  Pause,
  Play,
  RotateCcw,
  RotateCcwKey,
  Sparkles,
} from "lucide-react";
import { clsx } from "clsx";
import { Screen, Loading, Avatar, BackButton, CTAButton, SecondaryButton } from "@/components/ui";
import { PageTurnBook } from "@/components/BookSpreadView";
import {
  useBook,
  useContinueStory,
  useReading,
  useSavePlaybackProgress,
} from "@/lib/hooks";
import { apiGet } from "@/lib/client";
import { useAutomaticStoryCache } from "@/lib/useOffline";
import { formatDuration, toFa } from "@/lib/persian";
import {
  compileChildSpreads,
  compileSpreadCues,
  legacyPageIndexForSpread,
  progressSpreadIndex,
  isChildReadingReady,
  spreadIndexForTime,
} from "@/lib/childBook";
import {
  acknowledgeLocalPlaybackProgress,
  clearLocalPlaybackProgress,
  readLocalPlaybackProgress,
  writeLocalPlaybackProgress,
} from "@/lib/progress";
import { t } from "@/lib/strings";
import type { BookPageMode, ContinueStoryDTO, PlaybackProgressInput } from "@/lib/types";

const SPEEDS = [0.75, 1, 1.25] as const;
const CHROME_HIDE_MS = 3000;
const SPEED_STORAGE_KEY = "qeseh-reader-speed-v2";

type SleepChoice = null | "end" | 10 | 20 | 30;

function useWakeLock(active: boolean) {
  useEffect(() => {
    type Sentinel = { release: () => Promise<void>; released?: boolean };
    type WakeNavigator = Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<Sentinel> };
    };
    let sentinel: Sentinel | null = null;
    let disposed = false;

    const acquire = async () => {
      if (!active || document.visibilityState !== "visible") return;
      try {
        const next = await (navigator as WakeNavigator).wakeLock?.request("screen");
        if (disposed) await next?.release();
        else sentinel = next ?? null;
      } catch {
        // Playback remains fully functional when the platform denies wake lock.
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void acquire();
    };
    void acquire();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      void sentinel?.release().catch(() => undefined);
    };
  }, [active]);
}

export default function PlayerPage({
  params,
}: {
  params: Promise<{ bookId: string; readingId: string }>;
}) {
  const { bookId, readingId } = use(params);
  const router = useRouter();
  const { data: book, isPending: bookPending } = useBook(bookId);
  const { data: reading, isPending: readingPending } = useReading(readingId);
  const {
    data: savedProgress,
    isPending: savedProgressPending,
    isError: savedProgressError,
  } = useContinueStory(readingId);
  const { mutateAsync: saveProgress } = useSavePlaybackProgress();

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const serverUpdatedAtRef = useRef<string | null>(null);
  const pendingServerProgressRef = useRef<PlaybackProgressInput | null>(null);
  const progressSaveRunningRef = useRef(false);
  const lastCheckpointAtRef = useRef(0);
  const restoredRef = useRef(false);
  const resumeAfterTurnRef = useRef(false);
  const currentSpreadRef = useRef(0);
  const chromeHideTimerRef = useRef<number | null>(null);
  const latestProgressRef = useRef({
    positionSec: 0,
    pageIndex: 0,
    spreadId: null as string | null,
    spreadIndex: 0,
    completed: false,
    dirty: false,
  });

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const [chromeVisible, setChromeVisible] = useState(true);
  const [sleepChoice, setSleepChoice] = useState<SleepChoice>(null);
  const [audioFailed, setAudioFailed] = useState(false);

  const pageMode: BookPageMode = book?.pageMode ?? "SINGLE_PAGE";
  const spreads = useMemo(() => (book ? compileChildSpreads(book) : []), [book]);
  const cues = useMemo(
    () => (reading ? compileSpreadCues(reading, spreads, pageMode) : []),
    [pageMode, reading, spreads],
  );
  const resolvedDuration = duration || reading?.durationSec || 0;
  const childReady = Boolean(
    book && reading && isChildReadingReady(book, reading, spreads, cues),
  );
  useAutomaticStoryCache(childReady ? bookId : "");

  currentSpreadRef.current = spreadIndex;

  const saveServerProgress = useCallback(
    (input: PlaybackProgressInput) => {
      pendingServerProgressRef.current = input;
      if (progressSaveRunningRef.current) return;
      progressSaveRunningRef.current = true;
      void (async () => {
        try {
          while (pendingServerProgressRef.current) {
            const next = pendingServerProgressRef.current;
            pendingServerProgressRef.current = null;
            try {
              const saved = await saveProgress(next);
              serverUpdatedAtRef.current = saved.updatedAt;
              acknowledgeLocalPlaybackProgress(readingId, saved, saved.updatedAt);
            } catch {
              // Local progress remains the source for the next reconnect attempt.
            }
          }
        } finally {
          progressSaveRunningRef.current = false;
        }
      })();
    },
    [readingId, saveProgress],
  );

  const progressPayload = useCallback(
    (positionSec: number, index: number, completed = false): PlaybackProgressInput => ({
      readingId,
      positionSec,
      pageIndex: legacyPageIndexForSpread(index, pageMode, spreads),
      spreadId: spreads[index]?.id,
      spreadIndex: index,
      layoutRevision: book?.layoutRevision,
      completed,
    }),
    [book?.layoutRevision, pageMode, readingId, spreads],
  );

  const checkpoint = useCallback(
    (positionSec: number, index: number, completed = false, force = false) => {
      const payload = progressPayload(positionSec, index, completed);
      const legacyPageIndex =
        payload.pageIndex ?? legacyPageIndexForSpread(index, pageMode, spreads);
      latestProgressRef.current = {
        positionSec,
        pageIndex: legacyPageIndex,
        spreadId: payload.spreadId ?? null,
        spreadIndex: payload.spreadIndex ?? index,
        completed,
        dirty: true,
      };
      writeLocalPlaybackProgress({
        readingId,
        positionSec,
        pageIndex: legacyPageIndex,
        spreadId: payload.spreadId,
        spreadIndex: payload.spreadIndex,
        layoutRevision: payload.layoutRevision,
        completed,
        baseServerUpdatedAt: serverUpdatedAtRef.current,
      });
      const now = Date.now();
      if (!force && now - lastCheckpointAtRef.current < 5000) return;
      lastCheckpointAtRef.current = now;
      saveServerProgress(payload);
    },
    [pageMode, progressPayload, readingId, saveServerProgress, spreads],
  );

  const cueTime = useCallback(
    (index: number) => cues.find((cue) => cue.spreadIndex === index)?.timeSec,
    [cues],
  );

  const seekToSpread = useCallback(
    (index: number) => {
      const audio = audioRef.current;
      const time = cueTime(index);
      if (!audio || time == null) return audio?.currentTime ?? 0;
      audio.currentTime = time;
      setCurrentTime(time);
      return time;
    },
    [cueTime],
  );

  const clearChromeHideTimer = useCallback(() => {
    if (chromeHideTimerRef.current !== null) {
      window.clearTimeout(chromeHideTimerRef.current);
      chromeHideTimerRef.current = null;
    }
  }, []);

  const showChrome = useCallback(() => {
    setChromeVisible(true);
    clearChromeHideTimer();
    if (playing) {
      chromeHideTimerRef.current = window.setTimeout(() => {
        chromeHideTimerRef.current = null;
        setChromeVisible(false);
      }, CHROME_HIDE_MS);
    }
  }, [clearChromeHideTimer, playing]);

  const pauseForManualTurn = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    resumeAfterTurnRef.current ||= !audio.paused;
    if (!audio.paused) audio.pause();
  }, []);

  const goToSpread = useCallback(
    (target: number, manual = true) => {
      if (spreads.length === 0) return;
      const next = Math.max(0, Math.min(spreads.length - 1, target));
      if (next === currentSpreadRef.current) return;
      showChrome();
      if (manual) pauseForManualTurn();
      setSpreadIndex(next);
      currentSpreadRef.current = next;
      const time = manual ? seekToSpread(next) : audioRef.current?.currentTime ?? currentTime;
      if (manual) checkpoint(time, next, false, true);
    },
    [checkpoint, currentTime, pauseForManualTurn, seekToSpread, showChrome, spreads.length],
  );

  const settleTurn = useCallback(() => {
    if (!resumeAfterTurnRef.current) return;
    resumeAfterTurnRef.current = false;
    void audioRef.current?.play().catch(() => setAudioFailed(true));
  }, []);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setAudioFailed(false);
    if (!audio.paused) {
      audio.pause();
      return;
    }
    if (finished) {
      audio.currentTime = 0;
      setCurrentTime(0);
      setSpreadIndex(0);
      currentSpreadRef.current = 0;
      setFinished(false);
    }
    void audio.play().catch(() => setAudioFailed(true));
  }, [finished]);

  const seek = useCallback(
    (value: number, commit = false) => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.currentTime = value;
      setCurrentTime(value);
      const next = spreadIndexForTime(value, cues, spreads.length);
      setSpreadIndex(next);
      currentSpreadRef.current = next;
      checkpoint(value, next, false, commit);
    },
    [checkpoint, cues, spreads.length],
  );

  const replayTen = useCallback(() => {
    const nextTime = Math.max(0, (audioRef.current?.currentTime ?? currentTime) - 10);
    seek(nextTime, true);
    showChrome();
  }, [currentTime, seek, showChrome]);

  const replay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    setCurrentTime(0);
    setSpreadIndex(0);
    currentSpreadRef.current = 0;
    setFinished(false);
    checkpoint(0, 0, false, true);
    void audio.play().catch(() => setAudioFailed(true));
  }, [checkpoint]);

  const selectSpeed = (next: (typeof SPEEDS)[number]) => {
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
    try {
      localStorage.setItem(SPEED_STORAGE_KEY, String(next));
    } catch {
      /* storage is optional */
    }
  };

  useWakeLock(playing && !finished);

  useEffect(() => {
    try {
      const stored = Number(localStorage.getItem(SPEED_STORAGE_KEY));
      if (SPEEDS.includes(stored as (typeof SPEEDS)[number])) {
        setSpeed(stored as (typeof SPEEDS)[number]);
      }
    } catch {
      /* use the accessible default */
    }
  }, []);

  useEffect(() => {
    if (!playing) {
      clearChromeHideTimer();
      setChromeVisible(true);
      return;
    }
    showChrome();
    return clearChromeHideTimer;
  }, [clearChromeHideTimer, playing, showChrome]);

  useEffect(() => {
    if (typeof sleepChoice !== "number") return;
    const timer = window.setTimeout(() => {
      audioRef.current?.pause();
      setSleepChoice(null);
      setChromeVisible(true);
    }, sleepChoice * 60_000);
    return () => window.clearTimeout(timer);
  }, [sleepChoice]);

  useEffect(() => {
    restoredRef.current = false;
  }, [readingId]);

  useEffect(() => {
    if (restoredRef.current || savedProgressPending || !reading || !book || !audioRef.current) return;
    const local = readLocalPlaybackProgress(readingId);
    const savedUpdatedAt = savedProgress?.updatedAt ?? null;
    if (!savedProgressError) serverUpdatedAtRef.current = savedUpdatedAt;
    else if (local) serverUpdatedAtRef.current = local.baseServerUpdatedAt ?? null;

    const localFollowsServer =
      Boolean(local) && local?.baseServerUpdatedAt !== undefined && local.baseServerUpdatedAt === savedUpdatedAt;
    if (local && !savedProgressError && !localFollowsServer) clearLocalPlaybackProgress(readingId);
    const progress =
      local && (savedProgressError || localFollowsServer)
        ? local
        : savedProgress?.readingId === readingId
          ? savedProgress
          : null;

    if (local && localFollowsServer && navigator.onLine) {
      const index = progressSpreadIndex(local, spreads, pageMode);
      saveServerProgress(progressPayload(local.positionSec, index, local.completed));
    }
    if (!progress || progress.completed) {
      restoredRef.current = true;
      return;
    }

    const restoredTime = Math.min(Math.max(0, progress.positionSec), Math.max(0, reading.durationSec));
    const restoredSpread = progressSpreadIndex(progress, spreads, pageMode);
    audioRef.current.currentTime = restoredTime;
    setCurrentTime(restoredTime);
    setSpreadIndex(restoredSpread);
    currentSpreadRef.current = restoredSpread;
    restoredRef.current = true;
  }, [
    book,
    pageMode,
    progressPayload,
    reading,
    readingId,
    savedProgress,
    savedProgressError,
    savedProgressPending,
    saveServerProgress,
    spreads,
  ]);

  useEffect(() => {
    const syncLocalProgress = async () => {
      const local = readLocalPlaybackProgress(readingId);
      if (!local || !navigator.onLine) return;
      try {
        const remote = await apiGet<ContinueStoryDTO | null>(
          `/api/progress?readingId=${encodeURIComponent(readingId)}`,
        );
        const remoteUpdatedAt = remote?.updatedAt ?? null;
        serverUpdatedAtRef.current = remoteUpdatedAt;
        if (local.baseServerUpdatedAt === undefined || local.baseServerUpdatedAt !== remoteUpdatedAt) {
          clearLocalPlaybackProgress(readingId);
          return;
        }
        const index = progressSpreadIndex(local, spreads, pageMode);
        saveServerProgress(progressPayload(local.positionSec, index, local.completed));
      } catch {
        // Still offline; keep the checkpoint.
      }
    };
    const onOnline = () => void syncLocalProgress();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [pageMode, progressPayload, readingId, saveServerProgress, spreads]);

  useEffect(() => {
    const flush = () => {
      const latest = latestProgressRef.current;
      if (!latest.dirty) return;
      void fetch("/api/progress", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        credentials: "same-origin",
        keepalive: true,
        body: JSON.stringify({
          readingId,
          positionSec: latest.positionSec,
          pageIndex: latest.pageIndex,
          spreadId: latest.spreadId,
          spreadIndex: latest.spreadIndex,
          layoutRevision: book?.layoutRevision,
          completed: latest.completed,
        }),
      }).catch(() => undefined);
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [book?.layoutRevision, readingId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLButtonElement || target instanceof HTMLSelectElement) {
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "PageDown") {
        event.preventDefault();
        goToSpread(currentSpreadRef.current + 1);
      } else if (event.key === "ArrowRight" || event.key === "PageUp") {
        event.preventDefault();
        goToSpread(currentSpreadRef.current - 1);
      } else if (event.key === " ") {
        event.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goToSpread, togglePlay]);

  if (bookPending || readingPending) {
    return (
      <Screen mode="dark">
        <Loading />
      </Screen>
    );
  }

  if (!book || !reading) {
    return (
      <Screen mode="dark">
        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-6 text-center">
          <BookOpen className="h-14 w-14 text-white/45" aria-hidden="true" />
          <p className="max-w-sm text-base font-bold leading-7 text-white/80">{t.genericError}</p>
          <CTAButton onClick={() => router.push("/")} className="max-w-xs">
            {t.otherBooks}
          </CTAButton>
        </div>
      </Screen>
    );
  }

  if (!childReady) {
    return (
      <Screen mode="dark">
        <UnavailableStory
          onBack={() => router.push(book ? `/g/${book.groupId}` : "/")}
        />
      </Screen>
    );
  }

  const backHref = book.readings.length === 1 ? `/g/${book.groupId}` : `/b/${bookId}`;

  return (
    <Screen
      mode="dark"
      className="reader-screen max-h-[100dvh] overflow-hidden"
      onLandscapeBlockedChange={(blocked) => {
        if (blocked && audioRef.current && !audioRef.current.paused) audioRef.current.pause();
      }}
    >
      <audio
        ref={audioRef}
        src={reading.audioUrl}
        preload="metadata"
        onTimeUpdate={(event) => {
          const time = event.currentTarget.currentTime;
          setCurrentTime(time);
          const next = spreadIndexForTime(time, cues, spreads.length);
          if (next !== currentSpreadRef.current) {
            currentSpreadRef.current = next;
            setSpreadIndex(next);
          }
          checkpoint(time, next);
        }}
        onLoadedMetadata={(event) => {
          const next = event.currentTarget.duration;
          setDuration(Number.isFinite(next) ? next : reading.durationSec);
          event.currentTarget.playbackRate = speed;
        }}
        onPlay={() => {
          setPlaying(true);
          setAudioFailed(false);
          latestProgressRef.current.dirty = true;
        }}
        onPause={(event) => {
          setPlaying(false);
          if (!event.currentTarget.ended) {
            checkpoint(event.currentTarget.currentTime, currentSpreadRef.current, false, true);
          }
        }}
        onError={() => {
          setPlaying(false);
          setAudioFailed(true);
          setChromeVisible(true);
        }}
        onEnded={() => {
          setPlaying(false);
          setFinished(true);
          setSleepChoice(null);
          checkpoint(resolvedDuration, Math.max(0, spreads.length - 1), true, true);
        }}
      />

      {finished ? (
        <FinishedView
          bookName={book.name}
          onReplay={replay}
          onOtherBooks={() => router.push(`/g/${book.groupId}`)}
        />
      ) : (
        <main
          className="reader-canvas"
          data-testid="reader-layout"
          onPointerMove={showChrome}
          onPointerDown={showChrome}
          onFocusCapture={showChrome}
        >
          <div className="reader-book-stage">
            <PageTurnBook
              spreads={spreads}
              spreadIndex={spreadIndex}
              onInteractionStart={pauseForManualTurn}
              onSpreadChange={(next) => {
                if (next !== currentSpreadRef.current) {
                  currentSpreadRef.current = next;
                  setSpreadIndex(next);
                  const time = seekToSpread(next);
                  checkpoint(time, next, false, true);
                }
              }}
              onSettled={settleTurn}
            />
          </div>

          <button
            type="button"
            className={clsx("reader-edge reader-edge--previous", !chromeVisible && "reader-chrome--hidden")}
            onClick={() => goToSpread(spreadIndex - 1)}
            disabled={spreadIndex <= 0}
            aria-label="بازهٔ قبل"
          >
            <ChevronRight className="h-8 w-8" strokeWidth={2.4} />
          </button>
          <button
            type="button"
            className={clsx("reader-edge reader-edge--next", !chromeVisible && "reader-chrome--hidden")}
            onClick={() => goToSpread(spreadIndex + 1)}
            disabled={spreadIndex >= spreads.length - 1}
            aria-label="بازهٔ بعد"
          >
            <ChevronLeft className="h-8 w-8" strokeWidth={2.4} />
          </button>

          <header className={clsx("reader-topbar", !chromeVisible && "reader-chrome--hidden")}>
            <BackButton href={backHref} />
            <div className="min-w-0 flex-1 text-right">
              <h1 className="truncate font-display text-base font-extrabold text-white sm:text-lg">
                {book.name}
              </h1>
              <p className="truncate text-xs text-white/55">{t.withVoiceOf(reading.readerName)}</p>
            </div>
            <span className="fa-num reader-counter" aria-live="polite">
              {spreads.length ? `${toFa(spreadIndex + 1)} / ${toFa(spreads.length)}` : "—"}
            </span>
            <Avatar src={reading.readerPhotoUrl} name={reading.readerName} size={42} />
          </header>

          <ReaderControls
            visible={chromeVisible}
            currentTime={currentTime}
            duration={resolvedDuration}
            playing={playing}
            speed={speed}
            sleepChoice={sleepChoice}
            spreadIndex={spreadIndex}
            spreadCount={spreads.length}
            audioFailed={audioFailed}
            onSeek={seek}
            onTogglePlay={togglePlay}
            onReplayTen={replayTen}
            onSelectSpeed={selectSpeed}
            onSelectSleep={setSleepChoice}
            onSelectSpread={(next) => goToSpread(next)}
          />
        </main>
      )}
    </Screen>
  );
}

function UnavailableStory({ onBack }: { onBack: () => void }) {
  return (
    <main className="flex flex-1 items-center justify-center px-6 text-center">
      <div className="flex max-w-md flex-col items-center">
        <div className="grid h-20 w-20 place-items-center rounded-full bg-white/10 text-white/55">
          <BookOpen className="h-10 w-10" aria-hidden="true" />
        </div>
        <h1 className="mt-5 font-display text-2xl font-extrabold text-white">این قصه هنوز آماده نیست</h1>
        <p className="mt-2 text-sm leading-6 text-white/55">
          یک بزرگ‌تر باید صفحه‌ها و زمان صدای قصه را کامل کند.
        </p>
        <SecondaryButton onClick={onBack} className="mt-6 max-w-xs border-white/15 bg-white/10 text-white">
          بازگشت به کتاب‌ها
        </SecondaryButton>
      </div>
    </main>
  );
}

function ReaderControls({
  visible,
  currentTime,
  duration,
  playing,
  speed,
  sleepChoice,
  spreadIndex,
  spreadCount,
  audioFailed,
  onSeek,
  onTogglePlay,
  onReplayTen,
  onSelectSpeed,
  onSelectSleep,
  onSelectSpread,
}: {
  visible: boolean;
  currentTime: number;
  duration: number;
  playing: boolean;
  speed: (typeof SPEEDS)[number];
  sleepChoice: SleepChoice;
  spreadIndex: number;
  spreadCount: number;
  audioFailed: boolean;
  onSeek: (value: number, commit?: boolean) => void;
  onTogglePlay: () => void;
  onReplayTen: () => void;
  onSelectSpeed: (speed: (typeof SPEEDS)[number]) => void;
  onSelectSleep: (choice: SleepChoice) => void;
  onSelectSpread: (index: number) => void;
}) {
  const [menu, setMenu] = useState<"speed" | "sleep" | null>(null);
  const safeDuration = Math.max(duration, 0.1);
  const safeTime = Math.min(currentTime, safeDuration);
  const progress = (safeTime / safeDuration) * 100;

  return (
    <section className={clsx("reader-controls", !visible && "reader-chrome--hidden")} aria-label="کنترل پخش">
      {audioFailed && (
        <div className="reader-audio-error" role="alert">
          صدا باز نشد. اتصال را بررسی کن و دوباره بزن.
        </div>
      )}

      <div className="reader-timeline" dir="ltr">
        <span className="fa-num">{formatDuration(currentTime)}</span>
        <input
          type="range"
          min={0}
          max={safeDuration}
          step={0.1}
          value={safeTime}
          onChange={(event) => onSeek(Number(event.target.value))}
          onPointerUp={(event) => onSeek(Number(event.currentTarget.value), true)}
          onKeyUp={(event) => onSeek(Number(event.currentTarget.value), true)}
          onBlur={(event) => onSeek(Number(event.currentTarget.value), true)}
          aria-label="زمان قصه"
          aria-valuetext={`${formatDuration(currentTime)} از ${formatDuration(duration)}`}
          className="seek flex-1 cursor-pointer"
          dir="ltr"
          style={{
            background: `linear-gradient(to right, var(--color-accent-2) ${progress}%, rgba(255,255,255,0.22) ${progress}%) center / 100% 6px no-repeat`,
          }}
        />
        <span className="fa-num">{formatDuration(duration)}</span>
      </div>

      <div className="reader-controls__main">
        <MenuButton
          icon={<Clock3 className="h-5 w-5" />}
          label="زمان خواب"
          ariaLabel="زمان خواب"
          active={menu === "sleep"}
          onClick={() => setMenu((current) => (current === "sleep" ? null : "sleep"))}
        />
        <button type="button" className="reader-tool" onClick={onReplayTen} aria-label="ده ثانیه به عقب">
          <RotateCcwKey className="h-5 w-5" aria-hidden="true" />
          <span className="fa-num text-[11px]">۱۰ ثانیه</span>
        </button>
        <button
          type="button"
          onClick={onTogglePlay}
          className="reader-play"
          aria-label={audioFailed ? "تلاش دوباره برای پخش" : playing ? t.pause : t.start}
          aria-pressed={playing}
        >
          {playing ? (
            <Pause className="h-7 w-7" fill="currentColor" />
          ) : audioFailed ? (
            <RotateCcw className="h-7 w-7" />
          ) : (
            <Play className="h-7 w-7 -translate-x-px" fill="currentColor" />
          )}
        </button>
        <MenuButton
          icon={<Gauge className="h-5 w-5" />}
          label={`${toFa(speed)}×`}
          ariaLabel="سرعت پخش"
          active={menu === "speed"}
          onClick={() => setMenu((current) => (current === "speed" ? null : "speed"))}
        />
        <span className="reader-gesture-hint">برای ورق‌زدن بکش</span>
      </div>

      {menu === "speed" && (
        <div className="reader-popover reader-popover--speed" role="menu" aria-label="سرعت پخش">
          {SPEEDS.map((option) => (
            <button
              type="button"
              key={option}
              role="menuitemradio"
              aria-checked={option === speed}
              onClick={() => {
                onSelectSpeed(option);
                setMenu(null);
              }}
              className={clsx("reader-popover__item", option === speed && "is-selected")}
            >
              <span className="fa-num">{toFa(option)}×</span>
              {option === speed && <Check className="h-4 w-4" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}

      {menu === "sleep" && (
        <div className="reader-popover reader-popover--sleep" role="menu" aria-label="زمان خواب">
          {([
            [null, "خاموش"],
            [10, "۱۰ دقیقه"],
            [20, "۲۰ دقیقه"],
            [30, "۳۰ دقیقه"],
            ["end", "پایان قصه"],
          ] as const).map(([value, label]) => (
            <button
              type="button"
              key={value ?? "off"}
              role="menuitemradio"
              aria-checked={value === sleepChoice}
              onClick={() => {
                onSelectSleep(value);
                setMenu(null);
              }}
              className={clsx("reader-popover__item", value === sleepChoice && "is-selected")}
            >
              <span>{label}</span>
              {value === sleepChoice && <Check className="h-4 w-4" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}

      <SpreadRail current={spreadIndex} count={spreadCount} onSelect={onSelectSpread} />
    </section>
  );
}

function MenuButton({
  icon,
  label,
  active,
  onClick,
  ariaLabel,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      className={clsx("reader-tool", active && "is-active")}
      onClick={onClick}
      aria-expanded={active}
      aria-label={ariaLabel}
    >
      {icon}
      <span className="fa-num text-[11px]">{label}</span>
      <ChevronDown className="h-3 w-3" aria-hidden="true" />
    </button>
  );
}

function SpreadRail({ current, count, onSelect }: { current: number; count: number; onSelect: (index: number) => void }) {
  if (count <= 1) return null;
  return (
    <div className="reader-spread-rail no-scrollbar" aria-label="بازه‌های کتاب">
      {Array.from({ length: count }, (_, index) => (
        <button
          type="button"
          key={index}
          className={clsx("reader-spread-dot", current === index && "is-current")}
          aria-current={current === index ? "page" : undefined}
          aria-label={`بازهٔ ${toFa(index + 1)}`}
          onClick={() => onSelect(index)}
        >
          <span className="fa-num">{toFa(index + 1)}</span>
        </button>
      ))}
    </div>
  );
}

function FinishedView({
  bookName,
  onReplay,
  onOtherBooks,
}: {
  bookName: string;
  onReplay: () => void;
  onOtherBooks: () => void;
}) {
  return (
    <main className="relative flex flex-1 items-center justify-center overflow-hidden px-6 text-center">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(246,179,106,0.2),transparent_42%)]" />
      <div className="relative flex max-w-xl flex-col items-center">
        <div className="relative grid h-24 w-24 place-items-center rounded-full bg-white/10 text-[#ffd18f]">
          <MoonStar className="h-12 w-12" aria-hidden="true" />
          <Sparkles className="absolute -left-3 top-1 h-6 w-6" aria-hidden="true" />
        </div>
        <p className="mt-5 text-sm font-bold text-white/55">{bookName}</p>
        <h1 className="mt-1 font-display text-4xl font-extrabold text-white">پایان قصه</h1>
        <p className="mt-2 text-base text-white/60">شب خوش، قصه‌دوست کوچک</p>
        <div className="mt-7 grid w-full max-w-sm grid-cols-2 gap-3">
          <CTAButton onClick={onReplay}>
            <RotateCcw className="h-5 w-5" aria-hidden="true" />
            دوباره
          </CTAButton>
          <SecondaryButton onClick={onOtherBooks} className="border-white/15 bg-white/10 text-white">
            <BookOpen className="h-5 w-5" aria-hidden="true" />
            کتاب‌های دیگر
          </SecondaryButton>
        </div>
      </div>
    </main>
  );
}
