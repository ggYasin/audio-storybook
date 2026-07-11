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
      router.replace(`/parent/b/${bookId}/readings`);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.genericError);
    }
  };

  if (!book || !reading) {
    return (
      <Screen mode="parent">
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen mode="parent">
      <Header title={t.pageTimes} back={<BackButton href={`/parent/b/${bookId}/readings`} />} bordered />
      <Content>
        {error && <div className="mb-3"><Banner>{error}</Banner></div>}
        <TimestampEditor
          pages={book.pages}
          audioUrl={reading.audioUrl}
          duration={reading.durationSec}
          value={points}
          onChange={setPoints}
        />
      </Content>
      <BottomBar>
        <CTAButton onClick={save} loading={update.isPending}>
          {t.save}
        </CTAButton>
      </BottomBar>
    </Screen>
  );
}
