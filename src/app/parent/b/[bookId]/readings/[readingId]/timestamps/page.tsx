"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Screen, Content, Header, BackButton, Loading, BottomBar, CTAButton } from "@/components/ui";
import { Banner } from "@/components/forms";
import { TimestampEditor } from "@/components/TimestampEditor";
import { useBook, useReading, useUpdateReading } from "@/lib/hooks";
import { t } from "@/lib/strings";
import type { SyncPointDTO } from "@/lib/types";

/** Standalone «زمان صفحه‌ها» editor for an existing reading (from B4). */
export default function EditTimestampsPage({
  params,
}: {
  params: Promise<{ bookId: string; readingId: string }>;
}) {
  const { bookId, readingId } = use(params);
  const router = useRouter();
  const { data: book } = useBook(bookId);
  const { data: reading } = useReading(readingId);
  const update = useUpdateReading(bookId);

  const [points, setPoints] = useState<SyncPointDTO[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (reading && !ready) {
      setPoints(reading.syncPoints);
      setReady(true);
    }
  }, [reading, ready]);

  const save = async () => {
    setError(null);
    try {
      await update.mutateAsync({ id: readingId, syncPoints: points });
      router.replace(`/parent/b/${bookId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.genericError);
    }
  };

  if (!book || !reading) {
    return (
      <Screen mode="parent" className="max-w-none!">
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen mode="parent" className="max-w-none!">
      <Header title={t.pageTimes} back={<BackButton href={`/parent/b/${bookId}`} />} bordered />
      <Content className="mx-auto w-full max-w-[1120px] pb-8">
        {error && <div className="mb-3"><Banner>{error}</Banner></div>}
        <div className="mb-5 mt-3">
          <h2 className="text-[20px] font-extrabold text-ink">هماهنگی صدا و صفحه‌ها</h2>
          <p className="mt-1 text-[14px] leading-7 text-muted-2">
            صدا را پخش کنید و برای هر صفحه لحظهٔ شروعش را ثبت کنید.
          </p>
        </div>
        <TimestampEditor
          pages={book.pages}
          audioUrl={reading.audioUrl}
          duration={reading.durationSec}
          value={points}
          onChange={setPoints}
        />
      </Content>
      <BottomBar>
        <div className="mx-auto w-full max-w-[1120px]">
          <CTAButton onClick={save} loading={update.isPending}>
            {t.save}
          </CTAButton>
        </div>
      </BottomBar>
    </Screen>
  );
}
