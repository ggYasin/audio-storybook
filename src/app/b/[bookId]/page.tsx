"use client";

import { use, useEffect, useRef, useState } from "react";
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
  type AppOrientation,
} from "@/components/ui";
import { EmptyState } from "@/components/overlays";
import { BookCover } from "@/components/BookCover";
import { useBook } from "@/lib/hooks";
import { useAutomaticStoryCache } from "@/lib/useOffline";
import { themeGradient } from "@/lib/themes";
import { t } from "@/lib/strings";
import type { ReadingSummaryDTO } from "@/lib/types";

const PREVIEW_LENGTH_MS = 2400;

/**
 * A child sees the book first. Voice choice only becomes a decision when more than one
 * narrator is available; preview and start are always separate, valid controls.
 */
export default function ReaderPickerPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = use(params);
  const router = useRouter();
  const { data: book, isLoading } = useBook(bookId);
  useAutomaticStoryCache(bookId);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewTimerRef = useRef<number | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<AppOrientation>("portrait");
  const landscape = orientation === "landscape";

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
    if (book?.readings.length === 1) {
      router.replace(`/b/${bookId}/r/${book.readings[0].id}`);
    }
  }, [book, bookId, router]);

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
    <Screen
      mode="child"
      orientation={orientation}
      onOrientationChange={setOrientation}
    >
      <Header
        title={book?.name ?? ""}
        back={<BackButton href={book ? `/g/${book.groupId}` : "/"} />}
        display
      />
      <Content className="px-4 pb-10 sm:px-6 md:px-8">
        <div className="mx-auto w-full max-w-[1120px]">
          {isLoading ? (
            <Loading />
          ) : !book ? (
            <EmptyState icon={<BookOpen className="h-11 w-11" />} title={t.genericError} />
          ) : book.readings.length === 1 ? (
            <Loading />
          ) : book.readings.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-11 w-11" />}
              title={t.emptyNoReadings}
              hint={t.emptyNoReadingsHint}
            />
          ) : (
            <div
              className={`grid items-stretch pt-2 ${landscape ? "gap-4" : "gap-5 md:gap-7 lg:gap-10"}`}
              style={{
                gridTemplateColumns: landscape
                  ? "minmax(210px, 0.78fr) minmax(320px, 1.22fr)"
                  : "minmax(0, 1fr)",
              }}
            >
              <BookHero
                id={book.id}
                name={book.name}
                description={book.description}
                coverUrl={book.coverUrl}
                theme={book.groupTheme}
                compact={landscape}
              />

              <section className={`flex min-w-0 flex-col justify-center bg-white/70 p-4 shadow-soft backdrop-blur-sm ${
                landscape
                  ? "min-h-0 rounded-[24px] md:min-h-0! md:p-4"
                  : "rounded-[28px] sm:p-5 md:min-h-[480px] md:rounded-[32px] md:p-7"
              }`}>
                <div className="mb-5 text-center md:mb-6 md:text-right">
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
                <div className="grid gap-3 xl:grid-cols-2">
                  {book.readings.map((reading, index) => (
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
  compact,
}: {
  id: string;
  name: string;
  description: string;
  coverUrl: string | null;
  theme: string;
  compact: boolean;
}) {
  return (
    <section
      className={clsx(
        "relative flex items-center justify-center overflow-hidden",
        compact
          ? "min-h-0 rounded-[24px] p-4 sm:min-h-0 md:min-h-0!"
          : "min-h-[300px] rounded-[28px] p-6 sm:min-h-[360px] md:min-h-[480px] md:rounded-[32px] md:p-9",
      )}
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
          className="w-[42%] min-w-[128px] max-w-[205px]"
          coverClassName="rounded-[16px] shadow-[0_24px_40px_-18px_rgba(37,26,43,0.75)] md:rounded-[20px]"
        />
        <h1 className="mt-5 text-center font-display text-[24px] font-extrabold leading-tight text-white drop-shadow-sm md:text-[30px]">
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
