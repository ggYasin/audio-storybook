"use client";

import { use, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Play, Pause, Mic, Clock, Scissors } from "lucide-react";
import { Screen, Content, Header, BackButton, Loading, Avatar, CTAButton, BottomBar } from "@/components/ui";
import { EmptyState, ConfirmDialog } from "@/components/overlays";
import { Num } from "@/components/forms";
import { useBook, useDeleteReading } from "@/lib/hooks";
import { formatDuration } from "@/lib/persian";
import { t } from "@/lib/strings";
import type { ReadingSummaryDTO } from "@/lib/types";

/** B4 · Readings list. Reading rows + a chip row: زمان صفحه‌ها · برش صدا · حذف. */
export default function ReadingsPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = use(params);
  const router = useRouter();
  const { data: book, isLoading } = useBook(bookId);
  const deleteReading = useDeleteReading(bookId);
  const [deleting, setDeleting] = useState<ReadingSummaryDTO | null>(null);

  const hasPages = (book?.pages.length ?? 0) > 0;

  return (
    <Screen mode="parent">
      <Header
        title={`${book?.name ?? ""} — ${t.reading}‌ها`}
        back={<BackButton href={`/parent/b/${bookId}`} />}
        bordered
      />
      <Content>
        {isLoading || !book ? (
          <Loading />
        ) : book.readings.length === 0 ? (
          <EmptyState icon={<Mic className="h-11 w-11" />} title={t.emptyNoReadings} hint={t.emptyNoReadingsHint} />
        ) : (
          <div className="flex flex-col gap-3 pt-1">
            {book.readings.map((reading) => (
              <ReadingRow
                key={reading.id}
                reading={reading}
                onTimestamps={() => router.push(`/parent/b/${bookId}/readings/${reading.id}/timestamps`)}
                onTrim={() => router.push(`/parent/b/${bookId}/readings/${reading.id}/trim`)}
                onDelete={() => setDeleting(reading)}
              />
            ))}
          </div>
        )}
      </Content>

      <BottomBar>
        <CTAButton
          onClick={() => router.push(`/parent/b/${bookId}/readings/new`)}
          disabled={!hasPages}
        >
          <Plus className="h-5 w-5" />
          {t.addReading}
        </CTAButton>
        {book && !hasPages && (
          <p className="mt-2 text-center text-[13px] text-danger-text">
            ابتدا برای کتاب صفحه اضافه کنید.
          </p>
        )}
      </BottomBar>

      <ConfirmDialog
        open={!!deleting}
        title={t.deleteReadingTitle}
        message={
          <>
            {deleting ? t.withVoiceOf(deleting.readerName) : ""} {t.deleteForever}
          </>
        }
        loading={deleteReading.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await deleteReading.mutateAsync(deleting.id);
          setDeleting(null);
        }}
      />
    </Screen>
  );
}

function ReadingRow({
  reading,
  onTimestamps,
  onTrim,
  onDelete,
}: {
  reading: ReadingSummaryDTO;
  onTimestamps: () => void;
  onTrim: () => void;
  onDelete: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);

  const toggle = () => {
    if (!audioRef.current) {
      audioRef.current = new Audio(reading.audioUrl);
      audioRef.current.onended = () => setPlaying(false);
      audioRef.current.onpause = () => setPlaying(false);
    }
    const el = audioRef.current;
    if (playing) el.pause();
    else {
      void el.play();
      setPlaying(true);
    }
  };

  return (
    <div className="rounded-card bg-surface p-3 shadow-soft">
      <div className="flex items-center gap-3">
        <Avatar src={reading.readerPhotoUrl} name={reading.readerName} size={52} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] font-bold text-ink">{t.withVoiceOf(reading.readerName)}</p>
          <p className="fa-num text-[13px] text-muted">
            {formatDuration(reading.durationSec)} · <Num>{reading.pageCount}</Num> {t.page}
          </p>
        </div>
        <button
          onClick={toggle}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-fill-2 text-accent-2 active:scale-95"
          aria-label={t.preview}
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
        </button>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <ChipButton icon={<Clock className="h-4 w-4" />} label={t.pageTimes} onClick={onTimestamps} />
        <ChipButton icon={<Scissors className="h-4 w-4" />} label={t.trimAudio} onClick={onTrim} />
        <ChipButton label={t.delete} onClick={onDelete} danger />
      </div>
    </div>
  );
}

function ChipButton({
  icon,
  label,
  onClick,
  danger = false,
}: {
  icon?: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center justify-center gap-1.5 rounded-pill px-2 py-2 text-[13px] font-bold active:scale-95 ${
        danger ? "bg-danger-bg text-danger-text" : "bg-tag-bg text-tag-text"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
