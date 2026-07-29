"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Sparkles } from "lucide-react";
import {
  Screen,
  Content,
  BackButton,
  Loading,
  type AppOrientation,
} from "@/components/ui";
import { EmptyState } from "@/components/overlays";
import { BookCover } from "@/components/BookCover";
import { useGroupWithBooks } from "@/lib/hooks";
import { themeGradient } from "@/lib/themes";
import { t } from "@/lib/strings";

/** Child bookshelf: large covers, generous touch targets, and no management metadata. */
export default function BookshelfPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = use(params);
  const router = useRouter();
  const { data, isLoading } = useGroupWithBooks(groupId);
  const [orientation, setOrientation] = useState<AppOrientation>("portrait");
  const landscape = orientation === "landscape";
  const books = data?.books.filter((book) => book.pageCount > 0 && book.readingCount > 0) ?? [];

  return (
    <Screen
      mode="child"
      orientation={orientation}
      onOrientationChange={setOrientation}
    >
      <header className="relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-95"
          style={{ backgroundImage: themeGradient(data?.group.theme) }}
          aria-hidden="true"
        />
        <div
          className="absolute -left-14 -top-20 h-52 w-52 rounded-full bg-white/15"
          aria-hidden="true"
        />
        <div className={`relative mx-auto flex w-full max-w-[1280px] items-center gap-3 px-4 sm:px-6 md:px-8 ${
          landscape
            ? "min-h-20 pb-4 pt-2 md:min-h-20! md:pb-4"
            : "min-h-[116px] pb-7 pt-4 md:min-h-[150px] md:pb-9"
        }`}>
          <BackButton href="/" />
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-center gap-1.5 text-white/75">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span className="text-xs font-bold md:text-sm">دنیای قصه</span>
            </div>
            <h1 className="truncate font-display text-[28px] font-extrabold leading-tight text-white drop-shadow-sm sm:text-[34px] md:text-[42px]">
              {data?.group.name ?? ""}
            </h1>
          </div>
          <div
            className="hidden h-16 w-16 place-items-center rounded-full bg-white/15 text-white sm:grid md:h-20 md:w-20"
            aria-hidden="true"
          >
            <BookOpen className="h-8 w-8 md:h-10 md:w-10" />
          </div>
        </div>
        <div
          className="absolute -bottom-px left-0 right-0 h-6 rounded-t-[50%] bg-cream md:h-8"
          aria-hidden="true"
        />
      </header>

      <Content className="px-4 pb-10 pt-2 sm:px-6 md:px-8">
        <div className="mx-auto w-full max-w-[1280px]">
          {isLoading ? (
            <Loading />
          ) : !data || books.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-11 w-11" />}
              title={t.emptyNoBooks}
              hint={t.emptyNoBooksHint}
            />
          ) : (
            <>
              <p className="mb-5 px-1 text-sm font-medium text-muted-2 md:mb-7 md:text-base">
                یک کتاب بردار و قصه را شروع کن
              </p>
              <div
                className={`grid ${landscape ? "gap-x-5 gap-y-4" : "gap-x-5 gap-y-8 sm:gap-x-8 sm:gap-y-10 lg:gap-x-10"}`}
                style={{
                  gridTemplateColumns: `repeat(${landscape ? 5 : 2}, minmax(0, 1fr))`,
                }}
              >
                {books.map((book) => (
                  <div key={book.id} className="group flex min-w-0 flex-col items-center">
                    <BookCover
                      id={book.id}
                      name={book.name}
                      coverUrl={book.coverUrl}
                      onClick={() => router.push(`/b/${book.id}`)}
                      fluid
                      className="relative z-10 w-full max-w-[170px] md:max-w-[190px]"
                      coverClassName="rounded-[14px] shadow-[0_16px_25px_-14px_rgba(70,59,49,0.75)] transition-transform duration-200 group-hover:-translate-y-1 md:rounded-[18px]"
                    />
                    <div
                      className="-mt-1.5 h-3.5 w-full max-w-[205px] rounded-[5px] shadow-[0_8px_10px_-7px_rgba(86,57,27,0.75)] md:h-4"
                      style={{ backgroundImage: "linear-gradient(180deg,#E9C79C,#C8955E)" }}
                      aria-hidden="true"
                    />
                    <div
                      className="h-1.5 w-[92%] max-w-[190px] rounded-b-full bg-[#9f6e42]/20 blur-[1px]"
                      aria-hidden="true"
                    />
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </Content>
    </Screen>
  );
}
