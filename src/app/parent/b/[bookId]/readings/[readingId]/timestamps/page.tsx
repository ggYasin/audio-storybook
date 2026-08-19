"use client";

import { use, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Screen,
  Content,
  Header,
  BackButton,
  Loading,
  BottomBar,
  CTAButton,
} from "@/components/ui";
import { Banner } from "@/components/forms";
import { TimestampEditor } from "@/components/TimestampEditor";
import {
  useBook,
  usePublishReading,
  useReading,
  useSaveReadingCues,
} from "@/lib/hooks";
import { compileChildSpreads, compileSpreadCues } from "@/lib/childBook";
import { initializeSpreadCues } from "@/lib/cue-suggestions";
import { toFa } from "@/lib/persian";
import { t } from "@/lib/strings";
import type { SpreadCueDTO } from "@/lib/types";

export default function EditTimestampsPage({
  params,
}: {
  params: Promise<{ bookId: string; readingId: string }>;
}) {
  const { bookId, readingId } = use(params);
  const router = useRouter();
  const { data: book } = useBook(bookId);
  const { data: reading } = useReading(readingId);
  const saveCues = useSaveReadingCues(bookId);
  const publishReading = usePublishReading(bookId);
  const [points, setPoints] = useState<SpreadCueDTO[]>([]);
  const [suggestedSpreadIds, setSuggestedSpreadIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);
  const spreads = useMemo(() => (book ? compileChildSpreads(book) : []), [book]);

  useEffect(() => {
    if (!book || !reading || initialized) return;
    const initializedCues = initializeSpreadCues(
      spreads,
      compileSpreadCues(reading, spreads, book.pageMode),
      reading.cueSuggestions,
    );
    setPoints(initializedCues.cues);
    setSuggestedSpreadIds(initializedCues.suggestedSpreadIds);
    setInitialized(true);
  }, [book, initialized, reading, spreads]);

  const ordered = points.slice().sort((first, second) => first.spreadIndex - second.spreadIndex);
  const complete =
    suggestedSpreadIds.length === 0 &&
    ordered.length === spreads.length &&
    ordered[0]?.timeSec === 0 &&
    ordered.every((point, index) => index === 0 || point.timeSec > ordered[index - 1].timeSec);

  const save = async () => {
    if (!book || !reading) return;
    setError(null);
    try {
      await saveCues.mutateAsync({
        id: readingId,
        cues: ordered.map(({ spreadId, timeSec }) => ({ spreadId, timeSec })),
        durationSec: reading.durationSec,
        expectedRevision: book.contentRevision,
      });
      if (complete) await publishReading.mutateAsync({ id: readingId });
      router.replace(`/parent/b/${bookId}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t.genericError);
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
      <Header title="زمان ورق‌ها" back={<BackButton href={`/parent/b/${bookId}`} />} bordered />
      <Content className="mx-auto w-full max-w-[1120px] pb-8">
        {error ? (
          <div className="mb-3">
            <Banner>{error}</Banner>
          </div>
        ) : null}
        <div className="mb-5 mt-3">
          <h2 className="text-[20px] font-extrabold text-ink">هماهنگی صدا و ورق‌های باز</h2>
          <p className="mt-1 text-[14px] leading-7 text-muted-2">
            برای هر نمای دوصفحه‌ای فقط یک زمان ثبت کنید؛ همین زمان، ورق‌زدن کودک را هدایت می‌کند.
          </p>
        </div>
        <TimestampEditor
          spreads={spreads}
          audioUrl={reading.audioUrl}
          duration={reading.durationSec}
          value={points}
          onChange={setPoints}
          suggestedSpreadIds={suggestedSpreadIds}
          onSuggestedSpreadReviewed={(spreadId) =>
            setSuggestedSpreadIds((current) => current.filter((id) => id !== spreadId))
          }
        />
      </Content>
      <BottomBar>
        <div className="mx-auto w-full max-w-[1120px]">
          <CTAButton
            onClick={() => void save()}
            loading={saveCues.isPending || publishReading.isPending}
            disabled={suggestedSpreadIds.length > 0}
          >
            {suggestedSpreadIds.length > 0
              ? `ابتدا ${toFa(suggestedSpreadIds.length)} پیشنهاد را بازبینی کنید`
              : complete
                ? "ذخیره و آماده‌کردن برای کودک"
                : "ذخیره به‌عنوان پیش‌نویس"}
          </CTAButton>
        </div>
      </BottomBar>
    </Screen>
  );
}
