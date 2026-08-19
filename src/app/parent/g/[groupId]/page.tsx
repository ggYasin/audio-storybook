"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, ChevronLeft, Plus } from "lucide-react";
import { Screen, Content, Header, BackButton, Loading, CTAButton } from "@/components/ui";
import { EmptyState, BottomSheet } from "@/components/overlays";
import { BookCover } from "@/components/BookCover";
import { Num, TextField } from "@/components/forms";
import { useGroupWithBooks, useCreateBook } from "@/lib/hooks";
import { t } from "@/lib/strings";
import type { BookSummaryDTO } from "@/lib/types";

/** Cover-first book library for one group; grows from two phone columns to a tablet bookshelf. */
export default function BooksManagePage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = use(params);
  const router = useRouter();
  const { data, isLoading } = useGroupWithBooks(groupId);
  const createBook = useCreateBook();

  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");

  const submit = async () => {
    if (!name.trim()) return;
    const book = await createBook.mutateAsync({
      name: name.trim(),
      groupId,
      pageMode: "SINGLE_PAGE",
    });
    setAddOpen(false);
    setName("");
    router.push(`/parent/b/${book.id}`);
  };

  return (
    <Screen mode="parent" className="max-w-none!">
      <Header
        title={data?.group.name ?? ""}
        back={<BackButton href="/parent" />}
        action={
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="flex min-h-11 items-center gap-2 rounded-pill bg-accent-2 px-4 text-[14px] font-bold text-white shadow-cta transition active:scale-[0.98]"
          >
            <Plus className="h-5 w-5" />
            <span className="hidden sm:inline">{t.addBook}</span>
          </button>
        }
        bordered
      />

      <Content className="mx-auto w-full max-w-[1180px] pb-10">
        <div className="mb-5 mt-2">
          <p className="text-[14px] leading-7 text-muted-2 sm:text-[15px]">
            یک کتاب را باز کنید تا جلد، صفحه‌ها و خوانش‌هایش را در یک جا ویرایش کنید.
          </p>
        </div>

        {isLoading ? (
          <Loading />
        ) : !data || data.books.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-11 w-11" />}
            title={t.emptyNoBooks}
            hint={t.emptyNoBooksHint}
            action={
              <CTAButton onClick={() => setAddOpen(true)} className="px-7">
                <Plus className="h-5 w-5" />
                {t.addBook}
              </CTAButton>
            }
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 xl:grid-cols-5">
            {data.books.map((book) => (
              <BookCard
                key={book.id}
                book={book}
                onClick={() => router.push(`/parent/b/${book.id}`)}
              />
            ))}
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-[22px] border-2 border-dashed border-field-border bg-surface/45 p-4 text-accent-2 transition hover:bg-surface active:scale-[0.98]"
            >
              <span className="grid h-14 w-14 place-items-center rounded-full bg-fill-2">
                <Plus className="h-7 w-7" />
              </span>
              <span className="font-bold">{t.addBook}</span>
            </button>
          </div>
        )}
      </Content>

      <BottomSheet open={addOpen} onClose={() => setAddOpen(false)} title={t.addBook}>
        <div className="flex flex-col gap-4">
          <TextField
            label={t.bookName}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            placeholder={t.bookName}
          />
          <CTAButton onClick={submit} loading={createBook.isPending} disabled={!name.trim()}>
            {t.save}
          </CTAButton>
        </div>
      </BottomSheet>
    </Screen>
  );
}

function BookCard({ book, onClick }: { book: BookSummaryDTO; onClick: () => void }) {
  const noReadings = book.readingCount === 0;
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex min-w-0 flex-col rounded-[22px] bg-surface p-3 text-right shadow-soft transition hover:-translate-y-0.5 hover:shadow-card active:scale-[0.99] sm:p-4"
    >
      <BookCover
        id={book.id}
        name={book.name}
        coverUrl={book.coverUrl}
        width={3}
        height={4}
        fluid
        className="mx-auto max-w-40"
      />
      <div className="mt-3 flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-[16px] font-extrabold text-ink sm:text-[18px]">
            {book.name}
          </h2>
          <p className={`mt-0.5 text-[12px] sm:text-[13px] ${noReadings ? "font-bold text-danger-text" : "text-muted"}`}>
            {noReadings ? (
              t.noReadingLabel
            ) : (
              <>
                <Num>{book.readingCount}</Num> {t.reading} · <Num>{book.pageCount}</Num> {t.page}
              </>
            )}
          </p>
        </div>
        <ChevronLeft className="h-5 w-5 shrink-0 text-muted transition-transform group-hover:-translate-x-1" />
      </div>
    </button>
  );
}
