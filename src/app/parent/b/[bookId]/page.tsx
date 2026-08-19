"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Eye,
  ImagePlus,
  LockKeyhole,
  Mic,
  Plus,
  Scissors,
  Send,
  Trash2,
} from "lucide-react";
import {
  Screen,
  Content,
  Header,
  BackButton,
  Loading,
  CTAButton,
  Avatar,
} from "@/components/ui";
import { ConfirmDialog, PhotoSheet } from "@/components/overlays";
import { Banner, TextField, TextArea, FieldLabel, Num } from "@/components/forms";
import { BookCover } from "@/components/BookCover";
import {
  SpreadComposer,
  type ComposerSpread,
  type ComposerPageItem,
} from "@/components/SpreadComposer";
import {
  useAddBlankPage,
  useBook,
  useDeleteBook,
  useDeletePage,
  usePublishBook,
  useReorderPages,
  useUpdateBook,
  useUploadCover,
} from "@/lib/hooks";
import { formatDuration } from "@/lib/persian";
import { t } from "@/lib/strings";
import type { PageItemDTO, ReadingSummaryDTO } from "@/lib/types";

export default function BookEditPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = use(params);
  const router = useRouter();
  const { data: book, isLoading, refetch: refetchBook } = useBook(bookId);
  const updateBook = useUpdateBook(book?.groupId);
  const uploadCover = useUploadCover();
  const reorderPages = useReorderPages();
  const addBlank = useAddBlankPage(bookId);
  const publishBook = usePublishBook(bookId);
  const deleteBook = useDeleteBook(book?.groupId);
  const deletePage = useDeletePage(bookId);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [coverSheet, setCoverSheet] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const initializedBook = useRef<string | null>(null);

  useEffect(() => {
    if (book && initializedBook.current !== book.id) {
      setName(book.name);
      setDescription(book.description);
      initializedBook.current = book.id;
    }
  }, [book]);

  const composerSpreads = useMemo<ComposerSpread[]>(
    () =>
      (book?.spreads ?? []).map((spread) => ({
        id: spread.id,
        index: spread.index,
        right: toComposerItem(spread.right),
        left: toComposerItem(spread.left),
        image: toComposerItem(spread.full),
      })),
    [book?.spreads],
  );

  const save = async () => {
    if (!name.trim()) return;
    setActionError(null);
    try {
      await updateBook.mutateAsync({
        id: bookId,
        name: name.trim(),
        description,
        expectedRevision: book?.contentRevision,
      });
      setSavedFlash(true);
      window.setTimeout(() => setSavedFlash(false), 1500);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t.genericError);
      await refetchBook();
    }
  };

  if (isLoading || !book) {
    return (
      <Screen mode="parent" className="max-w-none!">
        <Loading />
      </Screen>
    );
  }

  const hasSpreads = book.spreadCount > 0;
  const readyReadings = book.readings.filter(
    (reading) =>
      reading.timingStatus === "READY" && reading.timedLayoutRevision === book.layoutRevision,
  );
  const canPublish = hasSpreads && readyReadings.length > 0;
  const structuralBusy = reorderPages.isPending || addBlank.isPending || deletePage.isPending;

  const handleStructural = async (action: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await action();
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t.genericError);
      await refetchBook();
    }
  };

  return (
    <Screen mode="parent" className="max-w-none!">
      <Header
        title={book.name}
        back={<BackButton href="/parent" />}
        bordered
        action={
          <button
            type="button"
            onClick={() => void save()}
            disabled={updateBook.isPending || !name.trim()}
            className="flex min-h-11 items-center gap-2 rounded-pill bg-accent-2 px-4 text-[14px] font-bold text-white shadow-cta disabled:opacity-60"
          >
            {savedFlash ? <Check className="h-4 w-4" /> : null}
            {savedFlash ? t.saved : t.save}
          </button>
        }
      />

      <Content className="mx-auto w-full max-w-[1280px] pb-10">
        {actionError ? (
          <div className="mb-4 pt-3">
            <Banner>{actionError}</Banner>
          </div>
        ) : null}

        <div className="grid gap-5 py-3 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start">
          <aside className="rounded-[24px] bg-surface p-4 shadow-soft lg:sticky lg:top-4">
            <BookCover
              id={book.id}
              name={name || book.name}
              coverUrl={book.coverUrl}
              width={3}
              height={4}
              fluid
              className="mx-auto max-w-40 sm:max-w-44 lg:max-w-48"
            />
            <div className="mt-4">
              <FieldLabel>{t.coverPhoto}</FieldLabel>
              <button
                type="button"
                onClick={() => setCoverSheet(true)}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-[14px] bg-fill-2 px-4 text-[14px] font-bold text-tag-text transition active:scale-[0.98]"
              >
                <ImagePlus className="h-5 w-5" />
                {book.coverUrl ? t.change : t.add}
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-4">
              <TextField label={t.bookName} value={name} onChange={(event) => setName(event.target.value)} />
              <TextArea
                label={t.description}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder={t.description}
              />
              <div className="rounded-[16px] bg-cream/60 p-3">
                <div className="flex items-center gap-2 text-[12px] font-extrabold text-ink">
                  <LockKeyhole className="h-4 w-4 text-accent-2" />
                  نوع ثابت کتاب
                </div>
                <p className="mt-1 text-[11px] leading-5 text-muted-2">
                  {book.pageMode === "SINGLE_PAGE"
                    ? "هر عکس یک صفحه است؛ دو صفحه کنار هم دیده می‌شوند."
                    : "هر عکس، دو صفحهٔ باز کتاب را با هم نشان می‌دهد."}
                </p>
              </div>
              <CTAButton onClick={() => void save()} loading={updateBook.isPending} disabled={!name.trim()}>
                {savedFlash ? t.saved : t.save}
              </CTAButton>
            </div>
          </aside>

          <div className="flex min-w-0 flex-col gap-5">
            <ReadinessPanel
              published={book.publicationStatus === "PUBLISHED"}
              hasSpreads={hasSpreads}
              readyCount={readyReadings.length}
              readingCount={book.readings.length}
              canPublish={canPublish}
              publishing={publishBook.isPending}
              onPreview={() => router.push(`/parent/b/${bookId}/preview`)}
              onPublish={() =>
                void handleStructural(() => publishBook.mutateAsync(book.contentRevision))
              }
            />

            <section className="rounded-[24px] bg-surface p-4 shadow-soft sm:p-5">
              <div className="mb-4">
                <h2 className="text-[18px] font-extrabold text-ink sm:text-[20px]">
                  ورق‌های کتاب
                </h2>
                <p className="mt-1 text-[12px] leading-6 text-muted sm:text-[13px]">
                  همین چیدمان، بدون تغییر در حالت کودک نمایش داده می‌شود.
                </p>
              </div>
              <SpreadComposer
                pageMode={book.pageMode}
                spreads={composerSpreads}
                busy={structuralBusy}
                onAdd={() => router.push(`/parent/b/${bookId}/capture`)}
                onPreview={() => router.push(`/parent/b/${bookId}/preview`)}
                onEdit={(pageId) => router.push(`/parent/b/${bookId}/capture?pageId=${pageId}`)}
                onReorder={(order) =>
                  reorderPages.mutateAsync({
                    id: bookId,
                    order,
                    expectedRevision: book.contentRevision,
                  }).then(() => undefined)
                }
                onInsertBlank={(beforePageId) =>
                  addBlank.mutateAsync({
                    beforePageId,
                    expectedRevision: book.contentRevision,
                  }).then(() => undefined)
                }
                onDelete={(pageId) =>
                  handleStructural(() =>
                    deletePage.mutateAsync({
                      pageId,
                      expectedRevision: book.contentRevision,
                    }),
                  )
                }
              />
            </section>

            <section className="rounded-[24px] bg-surface p-4 shadow-soft sm:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-extrabold text-ink sm:text-[20px]">
                    {t.reading}‌ها <span className="text-muted">(<Num>{book.readings.length}</Num>)</span>
                  </h2>
                  <p className="mt-1 text-[12px] leading-6 text-muted sm:text-[13px]">
                    برای هر ورق یک زمان ثبت می‌شود؛ صفحه‌های خالی زمان جدا ندارند.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => router.push(`/parent/b/${bookId}/readings/new`)}
                  disabled={!hasSpreads}
                  className="flex min-h-11 items-center gap-2 rounded-pill bg-accent-2 px-4 text-[14px] font-bold text-white shadow-cta disabled:opacity-50"
                >
                  <Plus className="h-5 w-5" />
                  {t.addReading}
                </button>
              </div>

              {!hasSpreads ? (
                <div className="rounded-[18px] bg-danger-bg px-4 py-3 text-[14px] font-bold text-danger-text">
                  ابتدا برای کتاب صفحه اضافه کنید.
                </div>
              ) : book.readings.length === 0 ? (
                <button
                  type="button"
                  onClick={() => router.push(`/parent/b/${bookId}/readings/new`)}
                  className="flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-[18px] border-2 border-dashed border-field-border text-accent-2 transition hover:bg-fill-2/40 active:scale-[0.99]"
                >
                  <Mic className="h-7 w-7" />
                  <span className="font-bold">{t.addReading}</span>
                  <span className="text-[12px] font-normal text-muted">{t.emptyNoReadingsHint}</span>
                </button>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {book.readings.map((reading) => (
                    <ReadingCard
                      key={reading.id}
                      reading={reading}
                      layoutRevision={book.layoutRevision}
                      onOpen={() => router.push(`/parent/b/${bookId}/readings`)}
                      onTimestamps={() =>
                        router.push(`/parent/b/${bookId}/readings/${reading.id}/timestamps`)
                      }
                      onTrim={() => router.push(`/parent/b/${bookId}/readings/${reading.id}/trim`)}
                    />
                  ))}
                </div>
              )}

              {book.readings.length > 0 ? (
                <button
                  type="button"
                  onClick={() => router.push(`/parent/b/${bookId}/readings`)}
                  className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-[16px] border-2 border-field-border bg-surface text-[14px] font-bold text-ink transition active:scale-[0.99]"
                >
                  مدیریت همهٔ خوانش‌ها
                  <ChevronLeft className="h-5 w-5" />
                </button>
              ) : null}
            </section>

            <button
              type="button"
              onClick={() => setDeleteOpen(true)}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-[18px] border-2 border-danger-text bg-surface font-bold text-danger-text transition active:scale-[0.99]"
            >
              <Trash2 className="h-5 w-5" />
              {t.delete} {t.book}
            </button>
          </div>
        </div>
      </Content>

      <PhotoSheet
        open={coverSheet}
        onClose={() => setCoverSheet(false)}
        aspectMode="3:4"
        onPicked={(files) => {
          const file = files[0];
          if (!file) return;
          void handleStructural(() =>
            uploadCover.mutateAsync({
              id: bookId,
              file,
              expectedRevision: book.contentRevision,
            }),
          );
        }}
      />
      <ConfirmDialog
        open={deleteOpen}
        title={t.deleteBookTitle}
        message={<>«{book.name}» {t.deleteForever}</>}
        loading={deleteBook.isPending}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={async () => {
          await deleteBook.mutateAsync(bookId);
          router.replace("/parent");
        }}
      />
    </Screen>
  );
}

function ReadinessPanel({
  published,
  hasSpreads,
  readyCount,
  readingCount,
  canPublish,
  publishing,
  onPreview,
  onPublish,
}: {
  published: boolean;
  hasSpreads: boolean;
  readyCount: number;
  readingCount: number;
  canPublish: boolean;
  publishing: boolean;
  onPreview: () => void;
  onPublish: () => void;
}) {
  return (
    <section
      className={`rounded-[24px] border p-4 shadow-soft sm:p-5 ${
        published ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"
      }`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            {published ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-700" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-amber-700" />
            )}
            <h2 className="text-[16px] font-extrabold text-ink">
              {published ? "این کتاب در حالت کودک دیده می‌شود" : "پیش‌نویس — هنوز برای کودک نمایش داده نمی‌شود"}
            </h2>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-bold">
            <StatusChip ok={hasSpreads} label="حداقل یک ورق" />
            <StatusChip ok={readingCount > 0} label="صدای راوی" />
            <StatusChip ok={readyCount > 0} label="زمان‌بندی بازبینی‌شده" />
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={onPreview}
            disabled={!hasSpreads}
            className="flex min-h-11 items-center gap-2 rounded-[14px] bg-surface px-3 text-[13px] font-bold text-ink shadow-soft disabled:opacity-45"
          >
            <Eye className="h-4.5 w-4.5" />
            پیش‌نمایش
          </button>
          {!published ? (
            <button
              type="button"
              onClick={onPublish}
              disabled={!canPublish || publishing}
              className="flex min-h-11 items-center gap-2 rounded-[14px] bg-emerald-700 px-4 text-[13px] font-bold text-white shadow-soft disabled:opacity-45"
            >
              <Send className="h-4.5 w-4.5" />
              انتشار برای کودک
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function StatusChip({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className={`rounded-full px-2.5 py-1 ${ok ? "bg-emerald-100 text-emerald-800" : "bg-white/70 text-amber-800"}`}>
      {ok ? "✓" : "○"} {label}
    </span>
  );
}

function ReadingCard({
  reading,
  layoutRevision,
  onOpen,
  onTimestamps,
  onTrim,
}: {
  reading: ReadingSummaryDTO;
  layoutRevision: number;
  onOpen: () => void;
  onTimestamps: () => void;
  onTrim: () => void;
}) {
  const ready =
    reading.timingStatus === "READY" && reading.timedLayoutRevision === layoutRevision;
  return (
    <article className="rounded-[18px] border border-hairline bg-cream/25 p-3.5">
      <div className="flex items-center gap-3">
        <Avatar src={reading.readerPhotoUrl} name={reading.readerName} size={52} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[15px] font-extrabold text-ink sm:text-[16px]">
            {t.withVoiceOf(reading.readerName)}
          </h3>
          <p className="fa-num mt-0.5 text-[12px] text-muted">
            {formatDuration(reading.durationSec)} · <Num>{reading.spreadCount}</Num> ورق
          </p>
          <span className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${ready ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>
            {ready ? "آمادهٔ کودک" : "نیازمند بازبینی زمان‌ها"}
          </span>
        </div>
        <button
          type="button"
          onClick={onOpen}
          aria-label={`${t.edit} ${t.withVoiceOf(reading.readerName)}`}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-fill-2 text-muted-2 transition active:scale-95"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onTimestamps}
          className="flex min-h-11 items-center justify-center gap-2 rounded-[13px] bg-tag-bg px-2 text-[13px] font-bold text-tag-text"
        >
          <Clock className="h-4 w-4" />
          زمان ورق‌ها
        </button>
        <button
          type="button"
          onClick={onTrim}
          className="flex min-h-11 items-center justify-center gap-2 rounded-[13px] bg-tag-bg px-2 text-[13px] font-bold text-tag-text"
        >
          <Scissors className="h-4 w-4" />
          {t.trimAudio}
        </button>
      </div>
    </article>
  );
}

function toComposerItem(item: PageItemDTO | null): ComposerPageItem | undefined {
  if (!item) return undefined;
  return {
    id: item.id,
    kind: item.kind,
    blankRole: item.blankRole,
    imageUrl: item.imageUrl,
    thumbnailUrl: item.thumbnailUrl,
  };
}
