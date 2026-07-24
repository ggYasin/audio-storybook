"use client";

import { use, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, Mic, Trash2 } from "lucide-react";
import { Screen, Content, Header, BackButton, Loading, CTAButton } from "@/components/ui";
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
import { t } from "@/lib/strings";

/** B3 · Book add/edit. Name + description + cover + RTL page grid (page ۱ top-right). */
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
      <Screen mode="parent">
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen mode="parent">
      <Header
        title={t.edit + " " + t.book}
        back={<BackButton href={`/parent/g/${book.groupId}`} />}
        bordered
        action={
          <button
            onClick={save}
            disabled={updateBook.isPending}
            className="flex items-center gap-1 rounded-pill bg-accent-2 px-4 py-1.5 text-[14px] font-bold text-white shadow-cta disabled:opacity-60"
          >
            {savedFlash ? <Check className="h-4 w-4" /> : null}
            {savedFlash ? t.saved : t.save}
          </button>
        }
      />

      <Content>
        <div className="flex flex-col gap-4 pt-1">
          <TextField label={t.bookName} value={name} onChange={(e) => setName(e.target.value)} />
          <TextArea
            label={t.description}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t.description}
          />

          {/* Cover row */}
          <div>
            <FieldLabel>{t.coverPhoto}</FieldLabel>
            <div className="flex items-center gap-3 rounded-[16px] border-2 border-field-border bg-cream/40 p-3">
              <BookCover id={book.id} name={book.name} coverUrl={book.coverUrl} width={44} height={64} />
              <span className="flex-1 text-[14px] text-muted-2">{t.coverPhoto}</span>
              <button
                onClick={() => setCoverSheet(true)}
                className="rounded-pill bg-tag-bg px-3 py-1.5 text-[13px] font-bold text-tag-text"
              >
                {t.change}
              </button>
            </div>
          </div>

          {/* Pages */}
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <FieldLabel>
                {t.pages} (<Num>{book.pages.length}</Num>)
              </FieldLabel>
              <span className="text-[12px] text-muted">{t.dragToReorder}</span>
            </div>
            <SortablePageGrid
              pages={book.pages}
              onReorder={(order) => reorderPages.mutate({ id: bookId, order })}
              onAdd={() => setPagesSheet(true)}
              onDelete={(pageId) => deletePage.mutate(pageId)}
            />
          </div>

          {/* Jump to readings (B4) */}
          <button
            onClick={() => router.push(`/parent/b/${bookId}/readings`)}
            className="mt-2 flex items-center gap-3 rounded-card bg-surface p-4 shadow-soft active:scale-[0.99]"
          >
            <span className="grid h-10 w-10 place-items-center rounded-full bg-fill-2 text-accent-2">
              <Mic className="h-5 w-5" />
            </span>
            <span className="flex-1 text-right text-[16px] font-bold text-ink">
              {t.reading}‌ها (<Num>{book.readingCount}</Num>)
            </span>
            <ChevronLeft className="h-5 w-5 text-muted" />
          </button>
        </div>
      </Content>

      <div className="px-4 pb-4 pt-2">
        <CTAButton onClick={save} loading={updateBook.isPending}>
          {t.save}
        </CTAButton>
        <button
          type="button"
          onClick={() => setDeleteOpen(true)}
          className="mt-3 flex h-[50px] w-full items-center justify-center gap-2 rounded-pill border-2 border-danger-text bg-surface font-bold text-danger-text active:scale-[0.99]"
        >
          <Trash2 className="h-5 w-5" />
          {t.delete}
        </button>
      </div>

      <PhotoSheet
        open={coverSheet}
        onClose={() => setCoverSheet(false)}
        onPicked={(files) => uploadCover.mutate({ id: bookId, file: files[0] })}
      />
      <PhotoSheet
        open={pagesSheet}
        onClose={() => setPagesSheet(false)}
        multiple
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
          router.replace(`/parent/g/${book.groupId}`);
        }}
      />
    </Screen>
  );
}
