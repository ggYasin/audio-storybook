"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { clsx } from "clsx";
import {
  Screen,
  Loading,
  Avatar,
  BackButton,
  CTAButton,
  SecondaryButton,
  type AppOrientation,
} from "@/components/ui";
import {
  useBook,
  useContinueStory,
  useReading,
  useSavePlaybackProgress,
} from "@/lib/hooks";
import { apiGet } from "@/lib/client";
import { useAutomaticStoryCache } from "@/lib/useOffline";
import { formatDuration, formatPageCounter, toFa } from "@/lib/persian";
import {
  acknowledgeLocalPlaybackProgress,
  clearLocalPlaybackProgress,
  readLocalPlaybackProgress,
  writeLocalPlaybackProgress,
} from "@/lib/progress";
import { t } from "@/lib/strings";
import type { ContinueStoryDTO, PlaybackProgressInput } from "@/lib/types";

const SPEEDS = [0.75, 1, 1.25, 1.5];
const SWIPE_MIN_PX = 56;
const SWIPE_MAX_MS = 900;

/**
 * Immersive, page-first player. Audio still drives page changes; swipe and visible buttons both
 * seek to a page marker. On landscape tablets the controls become a quiet side panel.
 */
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
  useAutomaticStoryCache(bookId);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastCheckpointAtRef = useRef(0);
  const restoredRef = useRef(false);
  const serverUpdatedAtRef = useRef<string | null>(null);
  const pendingServerProgressRef = useRef<PlaybackProgressInput | null>(null);
  const progressSaveRunningRef = useRef(false);
  const latestProgressRef = useRef({
    positionSec: 0,
    pageIndex: 0,
    completed: false,
    dirty: false,
  });
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [pageIndex, setPageIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const [orientation, setOrientation] = useState<AppOrientation>("portrait");

  const saveServerProgress = useCallback(
    (input: PlaybackProgressInput) => {
      // Keep at most one request in flight and one latest snapshot waiting.
      // Scrubbing can emit many input events; intermediate positions are disposable.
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
              // The local checkpoint remains available for automatic reconnect sync.
            }
          }
        } finally {
          progressSaveRunningRef.current = false;
        }
      })();
    },
    [readingId, saveProgress],
  );

  const pages = book?.pages ?? [];
  const totalPages = pages.length;
  const syncPoints = useMemo(
    () => (reading?.syncPoints ?? []).slice().sort((a, b) => a.timeSec - b.timeSec),
    [reading],
  );

  const pageForTime = useCallback(
    (time: number): number => {
      let nextIndex = 0;
      for (const syncPoint of syncPoints) {
        if (syncPoint.timeSec <= time + 0.02 && syncPoint.pageIndex < totalPages) {
          nextIndex = syncPoint.pageIndex;
        } else if (syncPoint.timeSec > time) {
          break;
        }
      }
      return Math.min(nextIndex, Math.max(0, totalPages - 1));
    },
    [syncPoints, totalPages],
  );

  const lastAutoPageRef = useRef(0);

  const checkpoint = useCallback(
    (positionSec: number, checkpointPage: number, completed = false, force = false) => {
      latestProgressRef.current = {
        positionSec,
        pageIndex: checkpointPage,
        completed,
        dirty: true,
      };
      writeLocalPlaybackProgress({
        readingId,
        positionSec,
        pageIndex: checkpointPage,
        completed,
        baseServerUpdatedAt: serverUpdatedAtRef.current,
      });
      const now = Date.now();
      if (!force && now - lastCheckpointAtRef.current < 5000) return;
      lastCheckpointAtRef.current = now;
      saveServerProgress({
        readingId,
        positionSec,
        pageIndex: checkpointPage,
        completed,
      });
    },
    [readingId, saveServerProgress],
  );

  const onTimeUpdate = () => {
    const audio = audioRef.current;
    if (!audio) return;
    setCurrentTime(audio.currentTime);
    const nextPage = pageForTime(audio.currentTime);
    if (nextPage !== lastAutoPageRef.current) {
      lastAutoPageRef.current = nextPage;
      setPageIndex(nextPage);
    }
    checkpoint(audio.currentTime, nextPage);
  };

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    if (finished) {
      audio.currentTime = 0;
      lastAutoPageRef.current = 0;
      setPageIndex(0);
      setFinished(false);
    }
    void audio.play();
  }, [finished]);

  const replay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    lastAutoPageRef.current = 0;
    setCurrentTime(0);
    setPageIndex(0);
    setFinished(false);
    checkpoint(0, 0, false, true);
    void audio.play();
  };

  const selectSpeed = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    if (audioRef.current) audioRef.current.playbackRate = nextSpeed;
  };

  const seek = (value: number, commit = false) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = value;
    setCurrentTime(value);
    const nextPage = pageForTime(value);
    lastAutoPageRef.current = nextPage;
    setPageIndex(nextPage);
    checkpoint(value, nextPage, false, commit);
  };

  const goToPage = useCallback(
    (target: number) => {
      if (totalPages === 0) return;
      const clamped = Math.max(0, Math.min(totalPages - 1, target));
      setPageIndex(clamped);
      const syncPoint = syncPoints.find((point) => point.pageIndex === clamped);
      if (syncPoint && audioRef.current) {
        audioRef.current.currentTime = syncPoint.timeSec;
        setCurrentTime(syncPoint.timeSec);
        lastAutoPageRef.current = clamped;
      }
      checkpoint(audioRef.current?.currentTime ?? currentTime, clamped, false, true);
    },
    [checkpoint, currentTime, syncPoints, totalPages],
  );

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [reading, speed]);

  useEffect(() => {
    restoredRef.current = false;
  }, [readingId]);

  useEffect(() => {
    latestProgressRef.current = {
      ...latestProgressRef.current,
      positionSec: currentTime,
      pageIndex,
      completed: finished,
    };
  }, [currentTime, finished, pageIndex]);

  useEffect(() => {
    if (restoredRef.current || savedProgressPending || !reading || !audioRef.current) return;

    const localProgress = readLocalPlaybackProgress(readingId);
    const savedServerUpdatedAt = savedProgress?.updatedAt ?? null;
    if (!savedProgressError) {
      serverUpdatedAtRef.current = savedServerUpdatedAt;
    } else if (localProgress) {
      // Preserve the server lineage captured before this offline reload.
      serverUpdatedAtRef.current = localProgress.baseServerUpdatedAt ?? null;
    }
    const localFollowsSavedServer =
      Boolean(localProgress) &&
      localProgress?.baseServerUpdatedAt !== undefined &&
      localProgress.baseServerUpdatedAt === savedServerUpdatedAt;

    if (localProgress && !savedProgressError && !localFollowsSavedServer) {
      clearLocalPlaybackProgress(readingId);
    }

    const progress =
      localProgress && (savedProgressError || localFollowsSavedServer)
        ? localProgress
        : savedProgress?.readingId === readingId
          ? savedProgress
          : null;

    if (localProgress && localFollowsSavedServer && navigator.onLine) {
      saveServerProgress({
        readingId,
        positionSec: localProgress.positionSec,
        pageIndex: localProgress.pageIndex,
        completed: localProgress.completed,
      });
    }

    if (!progress || progress.completed) {
      restoredRef.current = true;
      return;
    }

    const restoredTime = Math.min(
      Math.max(0, progress.positionSec),
      Math.max(0, reading.durationSec),
    );
    const restoredPage = Math.max(
      0,
      Math.min(progress.pageIndex, Math.max(0, totalPages - 1)),
    );
    audioRef.current.currentTime = restoredTime;
    setCurrentTime(restoredTime);
    setPageIndex(restoredPage);
    lastAutoPageRef.current = restoredPage;
    restoredRef.current = true;
  }, [
    reading,
    readingId,
    savedProgress,
    savedProgressError,
    savedProgressPending,
    saveServerProgress,
    totalPages,
  ]);

  useEffect(() => {
    const syncLocalProgress = async () => {
      const localProgress = readLocalPlaybackProgress(readingId);
      if (!localProgress || !navigator.onLine) return;

      try {
        const remote = await apiGet<ContinueStoryDTO | null>(
          `/api/progress?readingId=${encodeURIComponent(readingId)}`,
        );
        const remoteUpdatedAt = remote?.updatedAt ?? null;
        serverUpdatedAtRef.current = remoteUpdatedAt;

        // The server changed on another device while this one was offline.
        // Prefer that authoritative checkpoint instead of guessing from wall clocks.
        if (
          localProgress.baseServerUpdatedAt === undefined ||
          localProgress.baseServerUpdatedAt !== remoteUpdatedAt
        ) {
          clearLocalPlaybackProgress(readingId);
          return;
        }

        saveServerProgress({
          readingId,
          positionSec: localProgress.positionSec,
          pageIndex: localProgress.pageIndex,
          completed: localProgress.completed,
        });
      } catch {
        // Still effectively offline; keep the local checkpoint for the next online event.
      }
    };

    const onOnline = () => void syncLocalProgress();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [readingId, saveServerProgress]);

  useEffect(() => {
    const flushLatestProgress = () => {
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
          completed: latest.completed,
        }),
      }).catch(() => {
        // Best effort during navigation/page close; regular checkpoints handle the normal path.
      });
    };

    window.addEventListener("pagehide", flushLatestProgress);
    return () => {
      window.removeEventListener("pagehide", flushLatestProgress);
      flushLatestProgress();
    };
  }, [readingId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLButtonElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        goToPage(pageIndex + 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        goToPage(pageIndex - 1);
      } else if (event.key === " ") {
        event.preventDefault();
        togglePlay();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goToPage, pageIndex, togglePlay]);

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
          <p className="max-w-sm text-base font-bold leading-7 text-white/80">
            {t.genericError}
          </p>
          <CTAButton onClick={() => router.push("/")} className="max-w-xs">
            {t.otherBooks}
          </CTAButton>
        </div>
      </Screen>
    );
  }

  const resolvedDuration = duration || reading.durationSec;
  const spreadMode = orientation === "landscape";
  const spreadStart = spreadMode ? pageIndex - (pageIndex % 2) : pageIndex;
  const pageStep = spreadMode ? 2 : 1;

  return (
    <Screen
      mode="dark"
      orientation={orientation}
      onOrientationChange={setOrientation}
      className="max-h-[100dvh] overflow-hidden"
    >
      <audio
        ref={audioRef}
        src={reading.audioUrl}
        preload="metadata"
        onTimeUpdate={onTimeUpdate}
        onLoadedMetadata={(event) => {
          const nextDuration = event.currentTarget.duration;
          setDuration(Number.isFinite(nextDuration) ? nextDuration : reading.durationSec);
          event.currentTarget.playbackRate = speed;
        }}
        onPlay={() => {
          setPlaying(true);
          latestProgressRef.current.dirty = true;
        }}
        onPause={(event) => {
          setPlaying(false);
          if (!event.currentTarget.ended) {
            checkpoint(event.currentTarget.currentTime, pageIndex, false, true);
          }
        }}
        onEnded={() => {
          setPlaying(false);
          setFinished(true);
          checkpoint(
            resolvedDuration,
            Math.max(0, totalPages - 1),
            true,
            true,
          );
        }}
      />

      {finished ? (
        <FinishedView onReplay={replay} onOtherBooks={() => router.push(`/g/${book.groupId}`)} />
      ) : (
        <>
          <header
            className={clsx(
              "mx-auto flex w-full max-w-[1440px] items-center justify-between",
              spreadMode
                ? "min-h-14 px-3 py-1"
                : "px-3 pb-2 pt-3 sm:px-5 md:px-7 md:pt-5",
            )}
          >
            <BackButton
              href={book.readings.length === 1 ? `/g/${book.groupId}` : `/b/${bookId}`}
            />
            <div className="min-w-0 px-2 text-center">
              <p className="max-w-[44vw] truncate text-xs font-bold text-white/55 md:max-w-sm md:text-sm">
                {book.name}
              </p>
              <span
                className="fa-num mt-1 inline-flex rounded-full bg-white/12 px-4 py-1 text-sm font-extrabold text-white backdrop-blur-sm md:text-base"
                aria-live="polite"
              >
                {totalPages > 0 ? formatPageCounter(pageIndex + 1, totalPages) : "—"}
              </span>
            </div>
            <div className={clsx(spreadMode && "scale-90")}>
              <Avatar src={reading.readerPhotoUrl} name={reading.readerName} size={44} />
            </div>
          </header>

          <main
            className={clsx(
              "mx-auto min-h-0 w-full max-w-[1440px] flex-1",
              spreadMode
                ? "grid grid-cols-[minmax(0,1fr)_minmax(210px,34%)]"
                : "flex flex-col",
            )}
            data-testid="reader-layout"
          >
            <PageStage
              pages={pages}
              pageIndex={pageIndex}
              totalPages={totalPages}
              spreadMode={spreadMode}
              onPrevious={() => goToPage(spreadStart - pageStep)}
              onNext={() => goToPage(spreadStart + pageStep)}
            />

            <PlayerControls
              bookName={book.name}
              readerName={reading.readerName}
              readerPhotoUrl={reading.readerPhotoUrl}
              currentTime={currentTime}
              duration={resolvedDuration}
              playing={playing}
              speed={speed}
              pageIndex={pageIndex}
              totalPages={totalPages}
              spreadMode={spreadMode}
              spreadStart={spreadStart}
              onSeek={seek}
              onSeekCommit={(value) => seek(value, true)}
              onTogglePlay={togglePlay}
              onSelectSpeed={selectSpeed}
              onPrevious={() => goToPage(spreadStart - pageStep)}
              onNext={() => goToPage(spreadStart + pageStep)}
              onPageSelect={goToPage}
            />
          </main>
        </>
      )}
    </Screen>
  );
}

function PageStage({
  pages,
  pageIndex,
  totalPages,
  spreadMode,
  onPrevious,
  onNext,
}: {
  pages: Array<{ id: string; imageUrl: string }>;
  pageIndex: number;
  totalPages: number;
  spreadMode: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const pointerStart = useRef<{ id: number; x: number; y: number; at: number } | null>(null);

  const finishGesture = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStart.current;
    pointerStart.current = null;
    if (!start || start.id !== event.pointerId) return;

    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const elapsed = performance.now() - start.at;
    const relativeThreshold = Math.min(110, event.currentTarget.clientWidth * 0.14);
    const threshold = Math.max(SWIPE_MIN_PX, relativeThreshold);
    if (elapsed > SWIPE_MAX_MS || Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.25) {
      return;
    }

    // Reversed swipe direction: left-to-right (dx > 0) advances to next page; right-to-left (dx < 0) goes to previous page.
    if (dx > 0 && pageIndex < totalPages - 1) onNext();
    if (dx < 0 && pageIndex > 0) onPrevious();
  };

  const spreadStart = pageIndex - (pageIndex % 2);
  const visiblePages = spreadMode
    ? pages.slice(spreadStart, spreadStart + 2)
    : pages.slice(pageIndex, pageIndex + 1);
  const pageLabel =
    spreadMode && visiblePages.length > 1
      ? `صفحه‌های ${toFa(spreadStart + 1)} و ${toFa(spreadStart + 2)} از ${toFa(totalPages)}`
      : totalPages > 0
        ? t.pageXofY(toFa(pageIndex + 1), toFa(totalPages))
        : t.pages;

  return (
    <section
      className={clsx(
        "relative flex min-h-0 flex-1 items-center justify-center",
        spreadMode
          ? "px-2 py-1"
          : "min-h-[240px] px-3 py-2 sm:min-h-[320px] sm:px-5 md:px-8 md:py-4",
      )}
    >
      <div
        className="pointer-events-none absolute inset-4 rounded-[32px] bg-[radial-gradient(circle_at_50%_45%,rgba(255,255,255,0.10),transparent_68%)]"
        aria-hidden="true"
      />
      <div
        className={clsx(
          "relative h-full w-full overflow-hidden bg-black/10 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.75)] outline-none focus-visible:ring-4 focus-visible:ring-accent/70",
          spreadMode
            ? "grid grid-cols-2 rounded-[18px]"
            : "rounded-[22px] sm:rounded-[28px]",
        )}
        style={{ touchAction: "pan-y pinch-zoom" }}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          pointerStart.current = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            at: performance.now(),
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={finishGesture}
        onPointerCancel={() => {
          pointerStart.current = null;
        }}
        aria-label={pageLabel}
        data-testid={spreadMode ? "page-spread" : "single-page"}
      >
        {visiblePages.length > 0 ? (
          visiblePages.map((page, visibleIndex) => {
            const actualIndex = spreadMode ? spreadStart + visibleIndex : pageIndex;
            return (
              <div
                key={page.id}
                className={clsx(
                  "relative min-h-0 min-w-0 overflow-hidden",
                  spreadMode && visibleIndex === 0 && "border-l border-white/15",
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={page.imageUrl}
                  alt={t.pageLabel(toFa(actualIndex + 1))}
                  className="h-full w-full select-none object-contain motion-safe:transition-opacity motion-safe:duration-200"
                  draggable={false}
                  onDragStart={(event) => event.preventDefault()}
                />
                <span className="fa-num pointer-events-none absolute bottom-2 right-2 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-sm">
                  {t.pageLabel(toFa(actualIndex + 1))}
                </span>
              </div>
            );
          })
        ) : (
          <div className="grid h-full min-h-[260px] place-items-center text-white/60">
            <BookOpen className="h-12 w-12" aria-hidden="true" />
          </div>
        )}
      </div>
    </section>
  );
}

function PlayerControls({
  bookName,
  readerName,
  readerPhotoUrl,
  currentTime,
  duration,
  playing,
  speed,
  pageIndex,
  totalPages,
  spreadMode,
  spreadStart,
  onSeek,
  onSeekCommit,
  onTogglePlay,
  onSelectSpeed,
  onPrevious,
  onNext,
  onPageSelect,
}: {
  bookName: string;
  readerName: string;
  readerPhotoUrl: string | null;
  currentTime: number;
  duration: number;
  playing: boolean;
  speed: number;
  pageIndex: number;
  totalPages: number;
  spreadMode: boolean;
  spreadStart: number;
  onSeek: (value: number) => void;
  onSeekCommit: (value: number) => void;
  onTogglePlay: () => void;
  onSelectSpeed: (speed: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  onPageSelect: (pageIndex: number) => void;
}) {
  const [speedOpen, setSpeedOpen] = useState(false);
  const safeDuration = Math.max(duration, 0.1);
  const safeCurrentTime = Math.min(currentTime, safeDuration);
  const progressPercent = (safeCurrentTime / safeDuration) * 100;

  return (
    <aside
      className={clsx(
        "shrink-0",
        spreadMode
          ? "flex min-h-0 flex-col justify-center overflow-y-auto border-r border-white/10 bg-black/5 px-3 pb-2 pt-1"
          : "px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 sm:px-7 sm:pt-2 md:px-9",
      )}
    >
      <div className={clsx("items-center gap-3", spreadMode ? "mb-2 hidden min-[760px]:flex" : "hidden")}>
        <Avatar src={readerPhotoUrl} name={readerName} size={56} />
        <div className="min-w-0">
          <h1 className="truncate font-display text-xl font-extrabold text-white">{bookName}</h1>
          <p className="truncate text-sm text-white/55">{t.withVoiceOf(readerName)}</p>
        </div>
      </div>

      <PageRail
        pageIndex={pageIndex}
        totalPages={totalPages}
        onPageSelect={onPageSelect}
      />

      <div className={clsx("mt-2 flex items-center gap-2", !spreadMode && "sm:mt-3 sm:gap-3")}>
        <span className="fa-num w-10 shrink-0 text-xs font-bold text-white/75 sm:w-11 sm:text-[13px]">
          {formatDuration(currentTime)}
        </span>
        <input
          type="range"
          min={0}
          max={safeDuration}
          step={0.1}
          value={safeCurrentTime}
          onChange={(event) => onSeek(Number(event.target.value))}
          onPointerUp={(event) => onSeekCommit(Number(event.currentTarget.value))}
          onKeyUp={(event) => onSeekCommit(Number(event.currentTarget.value))}
          onBlur={(event) => onSeekCommit(Number(event.currentTarget.value))}
          aria-label="زمان قصه"
          aria-valuetext={`${formatDuration(currentTime)} از ${formatDuration(duration)}`}
          className="seek seek--rtl flex-1 cursor-pointer"
          dir="rtl"
          style={{
            height: "44px",
            background: `linear-gradient(to left, var(--color-accent-2) ${progressPercent}%, rgba(255,255,255,0.2) ${progressPercent}%) center / 100% 6px no-repeat`,
          }}
        />
        <span className="fa-num w-10 shrink-0 text-left text-xs font-bold text-white/75 sm:w-11 sm:text-[13px]">
          {formatDuration(duration)}
        </span>
      </div>

      <div className={clsx("grid grid-cols-[1fr_auto_1fr] items-center gap-2", spreadMode ? "mt-1" : "mt-3 sm:mt-4 sm:gap-3")}>
        <button
          type="button"
          onClick={onPrevious}
          disabled={(spreadMode ? spreadStart : pageIndex) <= 0}
          aria-label="صفحهٔ قبل"
          className={clsx(
            "justify-self-end grid place-items-center rounded-full bg-white/12 text-white transition-transform active:scale-95 disabled:opacity-25",
            spreadMode ? "h-10 w-10" : "h-12 w-12 sm:h-14 sm:w-14",
          )}
        >
          <ChevronRight className="h-7 w-7" strokeWidth={2.5} />
        </button>

        <button
          type="button"
          onClick={onTogglePlay}
          className={clsx(
            "hcta grid place-items-center rounded-full transition-transform active:scale-95",
            spreadMode ? "h-14 w-14" : "h-[68px] w-[68px] sm:h-[76px] sm:w-[76px]",
          )}
          aria-label={playing ? t.pause : t.start}
          aria-pressed={playing}
        >
          {playing ? (
            <Pause className="h-8 w-8" fill="currentColor" />
          ) : (
            <Play className="h-8 w-8 translate-x-[-1px]" fill="currentColor" />
          )}
        </button>

        <button
          type="button"
          onClick={onNext}
          disabled={(spreadMode ? spreadStart + 2 : pageIndex + 1) >= totalPages}
          aria-label="صفحهٔ بعد"
          className={clsx(
            "justify-self-start grid place-items-center rounded-full bg-white/12 text-white transition-transform active:scale-95 disabled:opacity-25",
            spreadMode ? "h-10 w-10" : "h-12 w-12 sm:h-14 sm:w-14",
          )}
        >
          <ChevronLeft className="h-7 w-7" strokeWidth={2.5} />
        </button>
      </div>

      <div className={clsx("relative flex justify-center", spreadMode ? "mt-1" : "mt-3")}>
        <button
          type="button"
          onClick={() => setSpeedOpen((open) => !open)}
          aria-label="سرعت پخش"
          aria-haspopup="menu"
          aria-expanded={speedOpen}
          className="fa-num flex min-h-11 items-center gap-1.5 rounded-full bg-white/10 px-4 text-sm font-bold text-white transition-colors hover:bg-white/15"
        >
          سرعت {toFa(speed)}×
          <ChevronRight
            className={clsx(
              "h-4 w-4 rotate-90 transition-transform motion-reduce:transition-none",
              speedOpen && "-rotate-90",
            )}
            aria-hidden="true"
          />
        </button>
        {speedOpen && (
          <div
            role="menu"
            aria-label="انتخاب سرعت پخش"
            className="absolute bottom-12 z-20 flex gap-1 rounded-2xl border border-white/10 bg-[#39344f] p-1.5 shadow-xl"
          >
            {SPEEDS.map((option) => (
              <button
                type="button"
                key={option}
                role="menuitemradio"
                aria-checked={option === speed}
                onClick={() => {
                  onSelectSpeed(option);
                  setSpeedOpen(false);
                }}
                className={clsx(
                  "fa-num grid h-10 min-w-12 place-items-center rounded-xl px-2 text-sm font-bold",
                  option === speed ? "bg-accent-2 text-white" : "text-white/75 hover:bg-white/10",
                )}
              >
                {toFa(option)}×
              </button>
            ))}
          </div>
        )}
      </div>

      <p className={clsx("text-center text-[11px] text-white/35 sm:text-xs", spreadMode ? "mt-1" : "mt-2")}>
        {t.swipeToTurn}
      </p>
    </aside>
  );
}

function PageRail({
  pageIndex,
  totalPages,
  onPageSelect,
}: {
  pageIndex: number;
  totalPages: number;
  onPageSelect: (pageIndex: number) => void;
}) {
  if (totalPages <= 1) return null;

  return (
    <div
      className="no-scrollbar mx-auto flex max-w-full gap-1.5 overflow-x-auto px-1 py-1"
      aria-label={t.pages}
    >
      {Array.from({ length: totalPages }, (_, index) => (
        <button
          type="button"
          key={index}
          onClick={() => onPageSelect(index)}
          aria-label={t.pageLabel(toFa(index + 1))}
          aria-current={index === pageIndex ? "page" : undefined}
          className={clsx(
            "fa-num grid h-7 min-w-7 shrink-0 place-items-center rounded-full text-[11px] font-extrabold transition-colors min-[1024px]:landscape:h-8 min-[1024px]:landscape:min-w-8 min-[1024px]:landscape:text-xs",
            index === pageIndex
              ? "bg-accent-2 text-white"
              : "bg-white/8 text-white/50 hover:bg-white/15 hover:text-white",
          )}
        >
          {toFa(index + 1)}
        </button>
      ))}
    </div>
  );
}

function FinishedView({ onReplay, onOtherBooks }: { onReplay: () => void; onOtherBooks: () => void }) {
  return (
    <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden px-6 text-center">
      <div
        className="absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(246,179,106,0.16),transparent_66%)]"
        aria-hidden="true"
      />
      <Sparkles
        className="absolute right-[18%] top-[22%] h-7 w-7 text-accent/55 motion-safe:animate-pulse"
        aria-hidden="true"
      />
      <Sparkles
        className="absolute bottom-[25%] left-[17%] h-5 w-5 text-white/25 motion-safe:animate-pulse"
        aria-hidden="true"
      />
      <div className="relative mb-6 grid h-32 w-32 place-items-center rounded-full border border-white/10 bg-white/8 shadow-[0_20px_60px_-30px_rgba(246,179,106,0.7)] md:h-40 md:w-40">
        <div className="hcta grid h-24 w-24 place-items-center rounded-full md:h-28 md:w-28">
          <BookOpen className="h-11 w-11 text-white md:h-14 md:w-14" aria-hidden="true" />
        </div>
      </div>
      <h1 className="relative font-display text-5xl font-extrabold text-white md:text-6xl">
        {t.theEnd}
      </h1>
      <p className="relative mb-8 mt-2 text-sm text-white/55 md:text-base">
        چه قصه‌ی قشنگی بود
      </p>
      <div className="relative flex w-full max-w-[300px] flex-col gap-3">
        <CTAButton onClick={onReplay}>
          <RotateCcw className="h-5 w-5" />
          {t.readAgain}
        </CTAButton>
        <SecondaryButton onClick={onOtherBooks} className="border-white/20 bg-transparent text-white">
          {t.otherBooks}
        </SecondaryButton>
      </div>
    </div>
  );
}
