"use client";

import { use, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Play, Pause, Mic, Clock, Scissors } from "lucide-react";
import { Screen, Content, Header, BackButton, Loading, Avatar, CTAButton } from "@/components/ui";
import { EmptyState, ConfirmDialog } from "@/components/overlays";
import { Num } from "@/components/forms";
import { useBook, useDeleteReading } from "@/lib/hooks";
import { formatDuration } from "@/lib/persian";
import { t } from "@/lib/strings";
import type { ReadingSummaryDTO } from "@/lib/types";

/** B4 · Readings list. Reading rows + a chip row: زمان صفحه‌ها · برش و بهبود صدا · حذف. */
export default function ReadingsPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = use(params);
  const router = useRouter();
  const { data: book, isLoading } = useBook(bookId);
  const deleteReading = useDeleteReading(bookId);
  const [deleting, setDeleting] = useState<ReadingSummaryDTO | null>(null);

  const hasPages = (book?.spreadCount ?? 0) > 0;

  return (
    <Screen mode="parent" className="max-w-none!">
      <Header
        title={`${book?.name ?? ""} — ${t.reading}‌ها`}
        back={<BackButton href={`/parent/b/${bookId}`} />}
        action={
          <button
            type="button"
            onClick={() => router.push(`/parent/b/${bookId}/readings/new`)}
            disabled={!hasPages}
            className="flex min-h-11 items-center gap-2 rounded-pill bg-accent-2 px-4 text-[14px] font-bold text-white shadow-cta disabled:opacity-50"
          >
            <Plus className="h-5 w-5" />
            <span className="hidden sm:inline">{t.addReading}</span>
          </button>
        }
        bordered
      />
      <Content className="mx-auto w-full max-w-[1120px] pb-10">
        <p className="mb-4 mt-2 text-[14px] leading-7 text-muted-2">
          هر خوانش را پیش‌نمایش کنید؛ برش، بهبود صدا و زمان صفحه‌ها برای ویرایش دقیق‌تر در دسترس‌اند.
        </p>
        {isLoading || !book ? (
          <Loading />
        ) : book.readings.length === 0 ? (
          <EmptyState
            icon={<Mic className="h-11 w-11" />}
            title={t.emptyNoReadings}
            hint={t.emptyNoReadingsHint}
            action={
              hasPages ? (
                <CTAButton onClick={() => router.push(`/parent/b/${bookId}/readings/new`)} className="px-7">
                  <Plus className="h-5 w-5" />
                  {t.addReading}
                </CTAButton>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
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
        {book && !hasPages && (
          <p className="mt-4 rounded-[16px] bg-danger-bg px-4 py-3 text-center text-[13px] font-bold text-danger-text">
            ابتدا برای کتاب صفحه اضافه کنید.
          </p>
        )}
      </Content>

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
    <article className="rounded-[22px] bg-surface p-4 shadow-soft">
      <div className="flex items-center gap-3">
        <Avatar src={reading.readerPhotoUrl} name={reading.readerName} size={58} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] font-bold text-ink">{t.withVoiceOf(reading.readerName)}</p>
          <p className="fa-num text-[13px] text-muted">
            {formatDuration(reading.durationSec)} · <Num>{reading.spreadCount}</Num> ورق
          </p>
          <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${reading.timingStatus === "READY" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>
            {reading.timingStatus === "READY" ? "آمادهٔ کودک" : "نیازمند بازبینی زمان‌ها"}
          </span>
        </div>
        <button
          onClick={toggle}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-fill-2 text-accent-2 transition active:scale-95"
          aria-label={t.preview}
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
        </button>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <ChipButton icon={<Clock className="h-4 w-4" />} label={t.pageTimes} onClick={onTimestamps} />
        <ChipButton icon={<Scissors className="h-4 w-4" />} label={t.trimAudio} onClick={onTrim} />
        <ChipButton label={t.delete} onClick={onDelete} danger className="col-span-2 sm:col-span-1" />
      </div>
    </article>
  );
}

function ChipButton({
  icon,
  label,
  onClick,
  danger = false,
  className = "",
}: {
  icon?: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex min-h-11 items-center justify-center gap-1.5 rounded-[13px] px-3 py-2 text-[13px] font-bold transition active:scale-95 ${
        danger ? "bg-danger-bg text-danger-text" : "bg-tag-bg text-tag-text"
      } ${className}`}
    >
      {icon}
      {label}
    </button>
  );
}
