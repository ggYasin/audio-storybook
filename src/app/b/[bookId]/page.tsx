"use client";

import { use, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Play, Pause, BookOpen } from "lucide-react";
import { clsx } from "clsx";
import { Screen, Content, Header, BackButton, Loading, Avatar } from "@/components/ui";
import { EmptyState } from "@/components/overlays";
import { BookCover } from "@/components/BookCover";
import { BookDownloadButton, ReadingDownloadButton } from "@/components/DownloadButton";
import { useBook } from "@/lib/hooks";
import { t } from "@/lib/strings";
import type { ReadingSummaryDTO } from "@/lib/types";

/**
 * A3 · Reader picker («این قصه را کی بخواند؟»). The child picks WHO reads (a face), not a
 * filename. Shown even for a single reading. ▶ plays a short voice sample.
 */
export default function ReaderPickerPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = use(params);
  const router = useRouter();
  const { data: book, isLoading } = useBook(bookId);

  return (
    <Screen mode="child">
      <Header title={book?.name ?? ""} back={<BackButton href={book ? `/g/${book.groupId}` : "/"} />} display />
      <Content>
        {isLoading ? (
          <Loading />
        ) : !book ? (
          <EmptyState icon={<BookOpen className="h-11 w-11" />} title={t.genericError} />
        ) : book.readings.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-11 w-11" />}
            title={t.emptyNoReadings}
            hint={t.emptyNoReadingsHint}
          />
        ) : (
          <>
            <div className="flex flex-col items-center gap-3 py-3">
              <BookCover id={book.id} name={book.name} coverUrl={book.coverUrl} width={84} height={132} />
              <p className="text-center font-display text-xl font-bold text-ink">{t.whoReads}</p>
              <BookDownloadButton bookId={book.id} />
            </div>
            <div className="flex flex-col gap-3">
              {book.readings.map((reading, i) => (
                <ReaderRow
                  key={reading.id}
                  reading={reading}
                  highlighted={i === 0}
                  onOpen={() => router.push(`/b/${bookId}/r/${reading.id}`)}
                />
              ))}
            </div>
          </>
        )}
      </Content>
    </Screen>
  );
}

function ReaderRow({
  reading,
  highlighted,
  onOpen,
}: {
  reading: ReadingSummaryDTO;
  highlighted: boolean;
  onOpen: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);

  const togglePreview = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!audioRef.current) {
      audioRef.current = new Audio(reading.audioUrl);
      audioRef.current.onended = () => setPlaying(false);
      audioRef.current.onpause = () => setPlaying(false);
    }
    const el = audioRef.current;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      el.currentTime = 0;
      void el.play();
      setPlaying(true);
      // Preview a ~1.4s «سلام» sample, then stop.
      window.setTimeout(() => {
        if (!el.paused) {
          el.pause();
          setPlaying(false);
        }
      }, 1400);
    }
  };

  return (
    <button
      onClick={onOpen}
      className={clsx(
        "flex items-center gap-3 rounded-card bg-surface p-3 text-right shadow-soft active:scale-[0.99]",
        highlighted && "ring-2 ring-accent-2",
      )}
      style={highlighted ? { boxShadow: "0 0 0 4px rgba(239,154,69,0.15)" } : undefined}
    >
      <Avatar src={reading.readerPhotoUrl} name={reading.readerName} size={64} ring={highlighted} />
      <span className="min-w-0 flex-1 truncate text-[17px] font-bold text-ink">
        {t.withVoiceOf(reading.readerName)}
      </span>
      <ReadingDownloadButton readingId={reading.id} />
      <span
        onClick={togglePreview}
        role="button"
        aria-label={t.preview}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-fill-2 text-accent-2 active:scale-95"
      >
        {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
      </span>
    </button>
  );
}

