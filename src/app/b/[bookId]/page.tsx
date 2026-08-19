"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Pause, Play, Sparkles, Volume2 } from "lucide-react";
import { clsx } from "clsx";
import {
  Screen,
  Content,
  Header,
  BackButton,
  Loading,
  Avatar,
} from "@/components/ui";
import { EmptyState } from "@/components/overlays";
import { BookCover } from "@/components/BookCover";
import { useBook } from "@/lib/hooks";
import { apiGet } from "@/lib/client";
import { useAutomaticStoryCache } from "@/lib/useOffline";
import {
  compileChildSpreads,
  compileSpreadCues,
  isChildReadingReady,
} from "@/lib/childBook";
import { themeGradient } from "@/lib/themes";
import { t } from "@/lib/strings";
import type { ReadingDetailDTO, ReadingSummaryDTO } from "@/lib/types";

const PREVIEW_LENGTH_MS = 2400;

/**
 * A child sees the book first. Voice choice only becomes a decision when more than one
 * narrator is available; preview and start are always separate, valid controls.
 */
export default function ReaderPickerPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = use(params);
  const router = useRouter();
  const { data: book, isLoading } = useBook(bookId);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewTimerRef = useRef<number | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [validatedReadings, setValidatedReadings] = useState<ReadingSummaryDTO[] | null>(null);
  const spreads = useMemo(() => (book ? compileChildSpreads(book) : []), [book]);
  const childBookReady = Boolean(
    book?.schemaVersion === 2 &&
      book.publicationStatus === "PUBLISHED" &&
      spreads.length > 0 &&
      book.spreadCount === spreads.length,
  );
  useAutomaticStoryCache(childBookReady ? bookId : "");
  const candidateReadings = useMemo(
    () =>
      childBookReady
        ? book?.readings.filter(
            (reading) =>
              reading.timingStatus === "READY" &&
              reading.timedLayoutRevision === book.layoutRevision &&
              reading.spreadCount === spreads.length,
          ) ?? []
        : [],
    [book, childBookReady, spreads.length],
  );

  // Book summaries intentionally stay compact, so validate each candidate's stable cue set before
  // showing or auto-opening it. This also protects direct URLs when stale offline data is present.
  useEffect(() => {
    let active = true;
    setValidatedReadings(null);
    if (!book || !childBookReady || candidateReadings.length === 0) {
      setValidatedReadings([]);
      return () => {
        active = false;
      };
    }

    void Promise.all(
      candidateReadings.map(async (summary) => {
        try {
          const detail = await apiGet<ReadingDetailDTO>(`/api/readings/${summary.id}`);
          const cues = compileSpreadCues(detail, spreads, book.pageMode);
          return isChildReadingReady(book, detail, spreads, cues) ? summary : null;
        } catch {
          return null;
        }
      }),
    ).then((results) => {
      if (active) {
        setValidatedReadings(
          results.filter((reading): reading is ReadingSummaryDTO => reading !== null),
        );
      }
    });

    return () => {
      active = false;
    };
  }, [book, candidateReadings, childBookReady, spreads]);

  const readyReadings = validatedReadings ?? [];
  const validatingReadings = childBookReady && validatedReadings === null;

  const stopPreview = () => {
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setPreviewingId(null);
  };

  useEffect(
    () => () => {
      if (previewTimerRef.current !== null) {
        window.clearTimeout(previewTimerRef.current);
      }
      if (audioRef.current) {
        audioRef.current.onended = null;
        audioRef.current.onerror = null;
        audioRef.current.pause();
      }
    },
    [],
  );

  useEffect(() => {
    if (readyReadings.length === 1) {
      router.replace(`/b/${bookId}/r/${readyReadings[0].id}`);
    }
  }, [bookId, readyReadings, router]);

  const togglePreview = (reading: ReadingSummaryDTO) => {
    if (previewingId === reading.id) {
      stopPreview();
      return;
    }

    stopPreview();
    const audio = new Audio(reading.audioUrl);
    audioRef.current = audio;
    audio.onended = stopPreview;
    audio.onerror = stopPreview;
    setPreviewingId(reading.id);
    void audio.play().catch(stopPreview);
    previewTimerRef.current = window.setTimeout(stopPreview, PREVIEW_LENGTH_MS);
  };

  const openReading = (readingId: string) => {
    stopPreview();
    router.push(`/b/${bookId}/r/${readingId}`);
  };

  return (
    <Screen mode="child">
      <Header
        title={book?.name ?? ""}
        back={<BackButton href={book ? `/g/${book.groupId}` : "/"} />}
        display
      />
      <Content className="overflow-y-hidden px-4 pb-4 sm:px-6 md:px-8">
        <div className="mx-auto h-full w-full max-w-[1240px]">
          {isLoading ? (
            <Loading />
          ) : !book ? (
            <EmptyState icon={<BookOpen className="h-11 w-11" />} title={t.genericError} />
          ) : !childBookReady ? (
            <EmptyState
              icon={<BookOpen className="h-11 w-11" />}
              title="این قصه هنوز آماده نیست"
              hint="یک بزرگ‌تر باید صفحه‌ها و صدای قصه را کامل کند."
            />
          ) : validatingReadings || readyReadings.length === 1 ? (
            <Loading />
          ) : readyReadings.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-11 w-11" />}
              title="این قصه هنوز آماده نیست"
              hint="یک بزرگ‌تر باید زمان ورق‌خوردن همهٔ صفحه‌ها را کامل کند."
            />
          ) : (
            <div className="grid h-full min-h-0 grid-cols-[minmax(12rem,0.72fr)_minmax(20rem,1.45fr)] items-stretch gap-4 pt-1">
              <BookHero
                id={book.id}
                name={book.name}
                description={book.description}
                coverUrl={book.coverUrl}
                theme={book.groupTheme}
              />

              <section className="flex min-h-0 min-w-0 flex-col justify-center rounded-[24px] bg-white/70 p-4 shadow-soft backdrop-blur-sm">
                <div className="mb-3 text-right">
                  <span className="mb-2 inline-grid h-10 w-10 place-items-center rounded-full bg-fill-2 text-accent-2">
                    <Volume2 className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h2 className="font-display text-[24px] font-extrabold text-ink md:text-[30px]">
                    {t.whoReads}
                  </h2>
                  <p className="mt-1 text-sm text-muted-2 md:text-base">
                    صدای دوست‌داشتنی‌ات را انتخاب کن
                  </p>
                </div>
                <div className="no-scrollbar grid min-h-0 gap-3 overflow-y-auto xl:grid-cols-2">
                  {readyReadings.map((reading, index) => (
                    <ReaderChoice
                      key={reading.id}
                      reading={reading}
                      highlighted={index === 0}
                      previewing={previewingId === reading.id}
                      onPreview={() => togglePreview(reading)}
                      onOpen={() => openReading(reading.id)}
                    />
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      </Content>
    </Screen>
  );
}

function BookHero({
  id,
  name,
  description,
  coverUrl,
  theme,
}: {
  id: string;
  name: string;
  description: string;
  coverUrl: string | null;
  theme: string;
}) {
  return (
    <section
      className="relative flex min-h-0 items-center justify-center overflow-hidden rounded-[24px] p-4"
      style={{ backgroundImage: themeGradient(theme) }}
    >
      <div
        className="absolute -right-16 -top-20 h-56 w-56 rounded-full border border-white/15 bg-white/10"
        aria-hidden="true"
      />
      <div
        className="absolute -bottom-20 -left-16 h-64 w-64 rounded-full border border-white/15 bg-white/10"
        aria-hidden="true"
      />
      <Sparkles
        className="absolute left-7 top-7 h-7 w-7 text-white/45"
        aria-hidden="true"
      />

      <div className="relative flex w-full flex-col items-center">
        <BookCover
          id={id}
          name={name}
          coverUrl={coverUrl}
          fluid
          className="w-[44%] min-w-[88px] max-w-[165px]"
          coverClassName="rounded-[16px] shadow-[0_24px_40px_-18px_rgba(37,26,43,0.75)] md:rounded-[20px]"
        />
        <h1 className="mt-3 text-center font-display text-[22px] font-extrabold leading-tight text-white drop-shadow-sm md:text-[28px]">
          {name}
        </h1>
        {description.trim() && (
          <p className="mt-1.5 line-clamp-2 max-w-md text-center text-sm leading-6 text-white/80 md:text-base">
            {description}
          </p>
        )}
      </div>
    </section>
  );
}

function ReaderChoice({
  reading,
  highlighted,
  previewing,
  onPreview,
  onOpen,
}: {
  reading: ReadingSummaryDTO;
  highlighted: boolean;
  previewing: boolean;
  onPreview: () => void;
  onOpen: () => void;
}) {
  return (
    <article
      className={clsx(
        "rounded-[22px] border-2 bg-white p-3.5 shadow-soft transition-colors md:p-4",
        highlighted ? "border-accent/70" : "border-transparent",
      )}
    >
      <div className="flex items-center gap-3">
        <Avatar
          src={reading.readerPhotoUrl}
          name={reading.readerName}
          size={64}
          ring={highlighted}
        />
        <span className="min-w-0 flex-1 truncate text-[16px] font-extrabold text-ink md:text-[17px]">
          {t.withVoiceOf(reading.readerName)}
        </span>
      </div>
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <button
          type="button"
          onClick={onOpen}
          className="hcta flex h-12 items-center justify-center gap-1.5 rounded-full px-4 text-[15px] font-extrabold transition-transform active:scale-[0.98]"
          aria-label={`شروع قصه ${t.withVoiceOf(reading.readerName)}`}
        >
          <BookOpen className="h-5 w-5" aria-hidden="true" />
          {t.start}
        </button>
        <button
          type="button"
          onClick={onPreview}
          aria-label={`${t.preview} ${t.withVoiceOf(reading.readerName)}`}
          aria-pressed={previewing}
          className={clsx(
            "grid h-12 w-12 place-items-center rounded-full transition-transform active:scale-95",
            previewing ? "bg-accent-2 text-white" : "bg-fill-2 text-accent-2",
          )}
        >
          {previewing ? (
            <Pause className="h-5 w-5" fill="currentColor" />
          ) : (
            <Play className="h-5 w-5 translate-x-[-1px]" fill="currentColor" />
          )}
        </button>
      </div>
    </article>
  );
}
