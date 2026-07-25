"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, ChevronLeft, Plus, SlidersHorizontal, Users, X } from "lucide-react";
import { Screen, Content, Header, Loading, CTAButton } from "@/components/ui";
import { BottomSheet, EmptyState } from "@/components/overlays";
import { BookCover } from "@/components/BookCover";
import { Banner, Num, TextField } from "@/components/forms";
import { useCreateBook, useStoryLibrary } from "@/lib/hooks";
import { t } from "@/lib/strings";
import type { StoryLibraryItemDTO } from "@/lib/types";

/** Flat story library: worlds stay invisible and parents work directly with books. */
export default function ParentStoryLibraryPage() {
  const router = useRouter();
  const { data: stories, isLoading } = useStoryLibrary();
  const createBook = useCreateBook();
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const openAdd = () => {
    setName("");
    setError(null);
    setAddOpen(true);
  };

  const createStory = async () => {
    if (!name.trim()) return;
    setError(null);
    try {
      const book = await createBook.mutateAsync({ name: name.trim() });
      setAddOpen(false);
      router.push(`/parent/b/${book.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.genericError);
    }
  };

  return (
    <Screen mode="parent" className="max-w-none!">
      <Header
        title="کتابخانهٔ قصه‌ها"
        action={
          <button
            type="button"
            onClick={() => router.push("/")}
            className="flex min-h-11 items-center gap-2 rounded-pill bg-surface px-4 text-[14px] font-bold text-ink shadow-soft transition active:scale-[0.98]"
          >
            {t.exit}
            <X className="h-4 w-4" />
          </button>
        }
        bordered
      />

      <Content className="mx-auto w-full max-w-[1180px] pb-10">
        <div className="mb-5 mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-[22px] font-extrabold text-ink sm:text-[26px]">
              قصه‌های شما
            </h2>
            <p className="mt-1 text-[14px] leading-7 text-muted-2">
              یک قصه را باز کنید تا جلد، صفحه‌ها و صداهایش را کنار هم بچینید.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <UtilityButton
              icon={<Users className="h-5 w-5" />}
              label={t.readers}
              onClick={() => router.push("/parent/readers")}
            />
            <UtilityButton
              icon={<SlidersHorizontal className="h-5 w-5" />}
              label={t.settings}
              onClick={() => router.push("/parent/settings")}
            />
            <button
              type="button"
              onClick={openAdd}
              className="flex min-h-12 items-center gap-2 rounded-[16px] bg-accent-2 px-4 font-bold text-white shadow-cta transition active:scale-[0.98]"
            >
              <Plus className="h-5 w-5" />
              افزودن قصه
            </button>
          </div>
        </div>

        {isLoading ? (
          <Loading />
        ) : !stories || stories.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-11 w-11" />}
            title={t.emptyNoBooks}
            hint="اولین قصه را بسازید؛ بعد صفحه‌ها و صدای راوی را به آن اضافه کنید."
            action={
              <CTAButton onClick={openAdd} className="px-7">
                <Plus className="h-5 w-5" />
                افزودن قصه
              </CTAButton>
            }
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 md:grid-cols-4 xl:grid-cols-5">
            {stories.map((story) => (
              <StoryCard
                key={story.id}
                story={story}
                onClick={() => router.push(`/parent/b/${story.id}`)}
              />
            ))}
            <button
              type="button"
              onClick={openAdd}
              className="flex min-h-64 flex-col items-center justify-center gap-3 rounded-[22px] border-2 border-dashed border-field-border bg-surface/45 p-4 text-accent-2 transition hover:bg-surface active:scale-[0.98]"
            >
              <span className="grid h-14 w-14 place-items-center rounded-full bg-fill-2">
                <Plus className="h-7 w-7" />
              </span>
              <span className="font-bold">افزودن قصه</span>
            </button>
          </div>
        )}
      </Content>

      <BottomSheet open={addOpen} onClose={() => setAddOpen(false)} title="افزودن قصه">
        <div className="flex flex-col gap-4">
          <TextField
            label={t.bookName}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void createStory();
            }}
            autoFocus
            placeholder={t.bookName}
          />
          {error && <Banner>{error}</Banner>}
          <CTAButton onClick={createStory} loading={createBook.isPending} disabled={!name.trim()}>
            {t.save}
          </CTAButton>
        </div>
      </BottomSheet>
    </Screen>
  );
}

function UtilityButton({
  icon,
  label,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 items-center justify-center gap-2 rounded-[16px] bg-surface px-4 font-bold text-ink shadow-soft transition active:scale-[0.98]"
    >
      <span className="text-accent-2">{icon}</span>
      {label}
    </button>
  );
}

function StoryCard({ story, onClick }: { story: StoryLibraryItemDTO; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex min-w-0 flex-col rounded-[22px] bg-surface p-3 text-right shadow-soft transition hover:-translate-y-0.5 hover:shadow-card active:scale-[0.99] sm:p-4"
    >
      <BookCover
        id={story.id}
        name={story.name}
        coverUrl={story.coverUrl}
        width={3}
        height={4}
        fluid
        className="mx-auto max-w-40"
      />
      <div className="mt-3 flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-display text-[16px] font-extrabold text-ink sm:text-[18px]">
            {story.name}
          </h3>
          <p className="mt-0.5 text-[12px] text-muted sm:text-[13px]">
            <Num>{story.pageCount}</Num> {t.page} · <Num>{story.readingCount}</Num> {t.reading}
          </p>
        </div>
        <ChevronLeft className="h-5 w-5 shrink-0 text-muted transition-transform group-hover:-translate-x-1" />
      </div>
    </button>
  );
}
