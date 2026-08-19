"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Check,
  ChevronLeft,
  Plus,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { Screen, Content, Header, Loading, CTAButton } from "@/components/ui";
import { BottomSheet, EmptyState } from "@/components/overlays";
import { BookCover } from "@/components/BookCover";
import { Banner, Num, TextField } from "@/components/forms";
import { useCreateBook, useStoryLibrary } from "@/lib/hooks";
import { t } from "@/lib/strings";
import type { BookPageMode, StoryLibraryItemDTO } from "@/lib/types";

export default function ParentStoryLibraryPage() {
  const router = useRouter();
  const { data: stories, isLoading } = useStoryLibrary();
  const createBook = useCreateBook();
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [pageMode, setPageMode] = useState<BookPageMode>("SINGLE_PAGE");
  const [error, setError] = useState<string | null>(null);

  const openAdd = () => {
    setName("");
    setPageMode("SINGLE_PAGE");
    setError(null);
    setAddOpen(true);
  };

  const createStory = async () => {
    if (!name.trim()) return;
    setError(null);
    try {
      const book = await createBook.mutateAsync({ name: name.trim(), pageMode });
      setAddOpen(false);
      router.push(`/parent/b/${book.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t.genericError);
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
              هر کتاب را به شکل ورق‌های واقعی بچینید، با صدا هماهنگ کنید و بعد برای کودک منتشر کنید.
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
            hint="اولین قصه را بسازید؛ بعد صفحه‌ها را اسکن کنید و صدای راوی را روی ورق‌ها بنشانید."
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
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void createStory();
            }}
            autoFocus
            placeholder={t.bookName}
          />

          <fieldset>
            <legend className="mb-2 text-[13px] font-bold text-ink">عکس صفحه‌ها را چطور می‌گیرید؟</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <PageModeCard
                selected={pageMode === "SINGLE_PAGE"}
                title="هر صفحه جداگانه"
                description="برنامه هر دو عکس را کنار هم می‌گذارد و صفحهٔ خالی هم می‌توانید اضافه کنید."
                illustration="single"
                onClick={() => setPageMode("SINGLE_PAGE")}
              />
              <PageModeCard
                selected={pageMode === "DOUBLE_SPREAD"}
                title="دو صفحه با هم"
                description="هر عکس عریض همان یک ورق کامل کتاب است و از وسط ورق می‌خورد."
                illustration="double"
                onClick={() => setPageMode("DOUBLE_SPREAD")}
              />
            </div>
            <p className="mt-2 text-[11px] leading-5 text-muted">
              بعد از افزودن اولین صفحه، نوع کتاب ثابت می‌ماند تا جفت‌ها و زمان صدا به‌هم نریزد.
            </p>
          </fieldset>

          {error ? <Banner>{error}</Banner> : null}
          <CTAButton onClick={createStory} loading={createBook.isPending} disabled={!name.trim()}>
            ساخت کتاب و افزودن صفحه‌ها
          </CTAButton>
        </div>
      </BottomSheet>
    </Screen>
  );
}

function PageModeCard({
  selected,
  title,
  description,
  illustration,
  onClick,
}: {
  selected: boolean;
  title: string;
  description: string;
  illustration: "single" | "double";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={`relative min-h-40 rounded-[18px] border-2 p-3 text-right transition active:scale-[0.99] ${
        selected
          ? "border-accent-2 bg-orange-50 shadow-soft"
          : "border-field-border bg-surface hover:bg-fill-2/30"
      }`}
    >
      <span
        className={`absolute left-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full ${
          selected ? "bg-accent-2 text-white" : "border-2 border-field-border bg-surface"
        }`}
      >
        {selected ? <Check className="h-4 w-4" /> : null}
      </span>
      <span className="mb-3 flex h-14 items-center justify-center rounded-[12px] bg-cream/65 p-2">
        {illustration === "single" ? (
          <span dir="ltr" className="flex items-center gap-1">
            <span className="h-10 w-7 rounded-[4px] border border-[#bca986] bg-white shadow-sm" />
            <Plus className="h-3.5 w-3.5 text-muted" />
            <span className="h-10 w-7 rounded-[4px] border border-[#bca986] bg-white shadow-sm" />
          </span>
        ) : (
          <span className="relative h-10 w-20 rounded-[5px] border border-[#bca986] bg-white shadow-sm after:absolute after:inset-y-0 after:left-1/2 after:w-px after:bg-[#c8b898]" />
        )}
      </span>
      <span className="block text-[14px] font-extrabold text-ink">{title}</span>
      <span className="mt-1 block text-[11px] leading-5 text-muted-2">{description}</span>
    </button>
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
      <div className="relative">
        <BookCover
          id={story.id}
          name={story.name}
          coverUrl={story.coverUrl}
          width={3}
          height={4}
          fluid
          className="mx-auto max-w-40"
        />
        <span
          className={`absolute left-2 top-2 rounded-full px-2 py-1 text-[10px] font-extrabold shadow-soft ${
            story.publicationStatus === "PUBLISHED"
              ? "bg-emerald-600 text-white"
              : "bg-surface/95 text-muted-2"
          }`}
        >
          {story.publicationStatus === "PUBLISHED" ? "منتشرشده" : "پیش‌نویس"}
        </span>
      </div>
      <div className="mt-3 flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-display text-[16px] font-extrabold text-ink sm:text-[18px]">
            {story.name}
          </h3>
          <p className="mt-0.5 text-[12px] text-muted sm:text-[13px]">
            <Num>{story.spreadCount}</Num> ورق · <Num>{story.readingCount}</Num> {t.reading}
          </p>
          <p className="mt-1 text-[10px] font-bold text-tag-text">
            {story.pageMode === "SINGLE_PAGE" ? "عکس‌های تک‌صفحه" : "عکس‌های دوصفحه‌ای"}
          </p>
        </div>
        <ChevronLeft className="h-5 w-5 shrink-0 text-muted transition-transform group-hover:-translate-x-1" />
      </div>
    </button>
  );
}
