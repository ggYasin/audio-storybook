"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, ChevronLeft, BookOpen } from "lucide-react";
import { clsx } from "clsx";
import { Screen, Content, Header, BackButton, Loading, Row, CTAButton, BottomBar } from "@/components/ui";
import { EmptyState, BottomSheet } from "@/components/overlays";
import { BookCover } from "@/components/BookCover";
import { Num, TextField } from "@/components/forms";
import { useGroupWithBooks, useCreateBook } from "@/lib/hooks";
import { t } from "@/lib/strings";
import type { BookSummaryDTO } from "@/lib/types";

/** B2 · Books manage. Book rows with cover, title, «۲ خوانش · ۱۲ صفحه». No-reading books dimmed. */
export default function BooksManagePage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = use(params);
  const router = useRouter();
  const { data, isLoading } = useGroupWithBooks(groupId);
  const createBook = useCreateBook();

  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");

  const submit = async () => {
    if (!name.trim()) return;
    const book = await createBook.mutateAsync({ name: name.trim(), groupId });
    setAddOpen(false);
    setName("");
    router.push(`/parent/b/${book.id}`);
  };

  return (
    <Screen mode="parent">
      <Header title={data?.group.name ?? ""} back={<BackButton href="/parent" />} bordered />
      <Content>
        {isLoading ? (
          <Loading />
        ) : !data || data.books.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-11 w-11" />}
            title={t.emptyNoBooks}
            hint={t.emptyNoBooksHint}
          />
        ) : (
          <div className="flex flex-col gap-3 pt-1">
            {data.books.map((book) => (
              <BookRow key={book.id} book={book} onClick={() => router.push(`/parent/b/${book.id}`)} />
            ))}
          </div>
        )}
      </Content>

      <BottomBar>
        <CTAButton onClick={() => setAddOpen(true)}>
          <Plus className="h-5 w-5" />
          {t.addBook}
        </CTAButton>
      </BottomBar>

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

function BookRow({ book, onClick }: { book: BookSummaryDTO; onClick: () => void }) {
  const noReadings = book.readingCount === 0;
  return (
    <Row onClick={onClick} className={clsx(noReadings && "opacity-70")}>
      <BookCover id={book.id} name={book.name} coverUrl={book.coverUrl} width={40} height={58} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[16px] font-bold text-ink">{book.name}</p>
        {noReadings ? (
          <p className="text-[13px] font-bold text-danger-text">{t.noReadingLabel}</p>
        ) : (
          <p className="text-[13px] text-muted">
            <Num>{book.readingCount}</Num> {t.reading} · <Num>{book.pageCount}</Num> {t.page}
          </p>
        )}
      </div>
      <ChevronLeft className="h-5 w-5 shrink-0 text-muted" />
    </Row>
  );
}
