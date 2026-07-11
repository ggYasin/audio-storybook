"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import { BookOpen } from "lucide-react";
import { Screen, Content, Header, BackButton, Loading } from "@/components/ui";
import { EmptyState } from "@/components/overlays";
import { BookCover } from "@/components/BookCover";
import { useGroupWithBooks } from "@/lib/hooks";
import { t } from "@/lib/strings";
import type { BookSummaryDTO } from "@/lib/types";

/**
 * A2 · Bookshelf. Book covers stand on wooden shelves, each shelf a row filling from the right.
 * Covers only — no metadata in child mode.
 */
export default function BookshelfPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = use(params);
  const router = useRouter();
  const { data, isLoading } = useGroupWithBooks(groupId);

  // Chunk books into shelves of 4 so each row gets its own wooden plank.
  const shelves: BookSummaryDTO[][] = [];
  if (data?.books) {
    for (let i = 0; i < data.books.length; i += 4) shelves.push(data.books.slice(i, i + 4));
  }

  return (
    <Screen mode="child">
      <Header title={data?.group.name ?? ""} back={<BackButton href="/" />} display />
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
          <div className="flex flex-col gap-1 pt-2">
            {shelves.map((shelf, idx) => (
              <div key={idx} className="mb-2">
                <div className="flex items-end justify-start gap-4 px-2">
                  {shelf.map((book) => (
                    <BookCover
                      key={book.id}
                      id={book.id}
                      name={book.name}
                      coverUrl={book.coverUrl}
                      onClick={() => router.push(`/b/${book.id}`)}
                    />
                  ))}
                </div>
                {/* wooden shelf plank */}
                <div
                  className="mt-[-6px] h-3 rounded-[4px] shadow-md"
                  style={{ backgroundImage: "linear-gradient(180deg,#E0BC91,#CBA06F)" }}
                />
              </div>
            ))}
          </div>
        )}
      </Content>
    </Screen>
  );
}
