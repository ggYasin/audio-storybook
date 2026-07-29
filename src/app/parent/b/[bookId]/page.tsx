"use client";

import { use, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  Clock,
  ImagePlus,
  Mic,
  Plus,
  Scissors,
  Trash2,
} from "lucide-react";
import { Screen, Content, Header, BackButton, Loading, CTAButton, Avatar } from "@/components/ui";
import { ConfirmDialog, PhotoSheet } from "@/components/overlays";
import { TextField, TextArea, FieldLabel, Num } from "@/components/forms";
import { BookCover } from "@/components/BookCover";
import { SortablePageGrid } from "@/components/SortablePageGrid";
import {
  useBook,
  useUpdateBook,
  useUploadCover,
  useAddPages,
  useReorderPages,
  useDeleteBook,
  useDeletePage,
} from "@/lib/hooks";
import { formatDuration } from "@/lib/persian";
import { t } from "@/lib/strings";

/** One unified book workspace: overview, pages and readings stay visible together on tablets. */
export default function BookEditPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = use(params);
  const router = useRouter();
  const { data: book, isLoading } = useBook(bookId);
  const updateBook = useUpdateBook(book?.groupId);
  const uploadCover = useUploadCover();
  const addPages = useAddPages();
  const reorderPages = useReorderPages();
  const deleteBook = useDeleteBook(book?.groupId);
  const deletePage = useDeletePage(bookId);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [coverSheet, setCoverSheet] = useState(false);
  const [pagesSheet, setPagesSheet] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const initialized = useRef(false);

  useEffect(() => {
    if (book && !initialized.current) {
      setName(book.name);
      setDescription(book.description);
      initialized.current = true;
    }
  }, [book]);

  const save = async () => {
    if (!name.trim()) return;
    await updateBook.mutateAsync({ id: bookId, name: name.trim(), description });
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 1500);
  };

  if (isLoading || !book) {
    return (
      <Screen mode="parent" className="max-w-none!">
        <Loading />
      </Screen>
    );
  }

  const hasPages = book.pages.length > 0;

  return (
    <Screen mode="parent" className="max-w-none!">
      <Header
        title={book.name}
        back={<BackButton href="/parent" />}
        bordered
        action={
          <button
            type="button"
            onClick={save}
            disabled={updateBook.isPending || !name.trim()}
            className="flex min-h-11 items-center gap-2 rounded-pill bg-accent-2 px-4 text-[14px] font-bold text-white shadow-cta disabled:opacity-60"
          >
            {savedFlash ? <Check className="h-4 w-4" /> : null}
            {savedFlash ? t.saved : t.save}
          </button>
        }
      />

      <Content className="mx-auto w-full max-w-[1240px] pb-10">
        <div className="grid gap-5 py-3 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start">
          <aside className="rounded-[24px] bg-surface p-4 shadow-soft lg:sticky lg:top-4">
            <div className="mb-5">
              <BookCover
                id={book.id}
                name={name || book.name}
                coverUrl={book.coverUrl}
                width={3}
                height={4}
                fluid
                className="mx-auto max-w-40 sm:max-w-44 lg:max-w-48"
              />
              <div className="mt-4 w-full text-right">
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
            </div>

            <div className="flex flex-col gap-4">
              <TextField label={t.bookName} value={name} onChange={(e) => setName(e.target.value)} />
              <TextArea
                label={t.description}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t.description}
              />
              <CTAButton onClick={save} loading={updateBook.isPending} disabled={!name.trim()}>
                {savedFlash ? t.saved : t.save}
              </CTAButton>
            </div>
          </aside>

          <div className="flex min-w-0 flex-col gap-5">
            <section className="rounded-[24px] bg-surface p-4 shadow-soft sm:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-extrabold text-ink sm:text-[20px]">
                    {t.pages} <span className="text-muted">(<Num>{book.pages.length}</Num>)</span>
                  </h2>
                  <p className="mt-1 text-[12px] leading-6 text-muted sm:text-[13px]">
                    برای جابه‌جایی، دستگیرهٔ هر صفحه را بکشید یا از دکمه‌های کنار آن استفاده کنید.
                  </p>
                  <p className="mt-1 text-[12px] leading-6 text-accent-2">
                    در نمای افقی کودک، صفحه‌های ۱ و ۲، سپس ۳ و ۴ کنار هم مثل یک کتاب باز
                    نمایش داده می‌شوند؛ تصویرهای دنباله‌دار را در همین جفت‌ها قرار دهید.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPagesSheet(true)}
                  className="flex min-h-11 items-center gap-2 rounded-pill bg-fill-2 px-4 text-[14px] font-bold text-accent-2 transition active:scale-[0.98]"
                >
                  <Plus className="h-5 w-5" />
                  {t.add} {t.page}
                </button>
              </div>
              <SortablePageGrid
                pages={book.pages}
                onReorder={async (order) => {
                  await reorderPages.mutateAsync({ id: bookId, order });
                }}
                onAdd={() => setPagesSheet(true)}
                onDelete={(pageId) => deletePage.mutate(pageId)}
              />
            </section>

            <section className="rounded-[24px] bg-surface p-4 shadow-soft sm:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-extrabold text-ink sm:text-[20px]">
                    {t.reading}‌ها <span className="text-muted">(<Num>{book.readings.length}</Num>)</span>
                  </h2>
                  <p className="mt-1 text-[12px] leading-6 text-muted sm:text-[13px]">
                    صدای راوی‌ها و زمان ورق خوردن صفحه‌ها را همین‌جا پیدا می‌کنید.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => router.push(`/parent/b/${bookId}/readings/new`)}
                  disabled={!hasPages}
                  className="flex min-h-11 items-center gap-2 rounded-pill bg-accent-2 px-4 text-[14px] font-bold text-white shadow-cta disabled:opacity-50"
                >
                  <Plus className="h-5 w-5" />
                  {t.addReading}
                </button>
              </div>

              {!hasPages ? (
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
                    <article key={reading.id} className="rounded-[18px] border border-hairline bg-cream/25 p-3.5">
                      <div className="flex items-center gap-3">
                        <Avatar src={reading.readerPhotoUrl} name={reading.readerName} size={52} />
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-[15px] font-extrabold text-ink sm:text-[16px]">
                            {t.withVoiceOf(reading.readerName)}
                          </h3>
                          <p className="fa-num mt-0.5 text-[12px] text-muted">
                            {formatDuration(reading.durationSec)} · <Num>{reading.pageCount}</Num> {t.page}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => router.push(`/parent/b/${bookId}/readings`)}
                          aria-label={`${t.edit} ${t.withVoiceOf(reading.readerName)}`}
                          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-fill-2 text-muted-2 transition active:scale-95"
                        >
                          <ChevronLeft className="h-5 w-5" />
                        </button>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            router.push(`/parent/b/${bookId}/readings/${reading.id}/timestamps`)
                          }
                          className="flex min-h-11 items-center justify-center gap-2 rounded-[13px] bg-tag-bg px-2 text-[13px] font-bold text-tag-text"
                        >
                          <Clock className="h-4 w-4" />
                          {t.pageTimes}
                        </button>
                        <button
                          type="button"
                          onClick={() => router.push(`/parent/b/${bookId}/readings/${reading.id}/trim`)}
                          className="flex min-h-11 items-center justify-center gap-2 rounded-[13px] bg-tag-bg px-2 text-[13px] font-bold text-tag-text"
                        >
                          <Scissors className="h-4 w-4" />
                          {t.trimAudio}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              {book.readings.length > 0 && (
                <button
                  type="button"
                  onClick={() => router.push(`/parent/b/${bookId}/readings`)}
                  className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-[16px] border-2 border-field-border bg-surface text-[14px] font-bold text-ink transition active:scale-[0.99]"
                >
                  مدیریت همهٔ خوانش‌ها
                  <ChevronLeft className="h-5 w-5" />
                </button>
              )}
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
        onPicked={(files) => files[0] && uploadCover.mutate({ id: bookId, file: files[0] })}
      />
      <PhotoSheet
        open={pagesSheet}
        onClose={() => setPagesSheet(false)}
        multiple
        aspectMode="3:4"
        onPicked={(files) => addPages.mutate({ id: bookId, files })}
      />
      <ConfirmDialog
        open={deleteOpen}
        title={t.deleteBookTitle}
        message={
          <>
            «{book.name}» {t.deleteForever}
          </>
        }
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
