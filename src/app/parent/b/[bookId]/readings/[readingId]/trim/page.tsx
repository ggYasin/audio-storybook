"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Screen, Content, Header, BackButton, Loading, BottomBar, CTAButton } from "@/components/ui";
import { Banner } from "@/components/forms";
import { TrimEditor } from "@/components/TrimEditor";
import { useBook, useReading, useRetrimReading } from "@/lib/hooks";
import { decodeAudio, trimToWav } from "@/lib/audio";
import { shiftSyncPoints } from "@/lib/sync";
import { t } from "@/lib/strings";

/** Standalone «برش صدا» re-trim for an existing reading (from B4). Shifts sync points on save. */
export default function EditTrimPage({
  params,
}: {
  params: Promise<{ bookId: string; readingId: string }>;
}) {
  const { bookId, readingId } = use(params);
  const router = useRouter();
  const { data: book } = useBook(bookId);
  const { data: reading } = useReading(readingId);
  const retrim = useRetrimReading(bookId);

  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [trim, setTrim] = useState({ start: 0, end: 0 });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Fetch + decode the existing audio once.
  useEffect(() => {
    let cancelled = false;
    if (!reading || buffer) return;
    (async () => {
      try {
        const res = await fetch(reading.audioUrl);
        const buf = await decodeAudio(await res.arrayBuffer());
        if (!cancelled) {
          setBuffer(buf);
          setTrim({ start: 0, end: buf.duration });
        }
      } catch {
        if (!cancelled) setError("بارگذاری صدا ممکن نشد.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reading, buffer]);

  const save = async () => {
    if (!buffer || !reading || !book) return;
    setBusy(true);
    setError(null);
    try {
      const blob = trimToWav(buffer, trim.start, trim.end);
      const duration = trim.end - trim.start;
      const shifted = shiftSyncPoints(reading.syncPoints, trim.start, duration, book.pages.length);
      const fd = new FormData();
      fd.append("audio", blob, "reading.wav");
      fd.append("durationSec", String(duration));
      fd.append("syncPoints", JSON.stringify(shifted));
      await retrim.mutateAsync({ id: readingId, fd });
      router.replace(`/parent/b/${bookId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.genericError);
      setBusy(false);
    }
  };

  if (!book || !reading || !buffer) {
    return (
      <Screen mode="parent" className="max-w-none!">
        <Header title={t.trimAudio} back={<BackButton href={`/parent/b/${bookId}/readings`} />} bordered />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen mode="parent" className="max-w-none!">
      <Header title={t.trimAudio} back={<BackButton href={`/parent/b/${bookId}`} />} bordered />
      <Content className="mx-auto w-full max-w-[1120px] pb-8">
        {error && <div className="mb-3"><Banner>{error}</Banner></div>}
        <div className="pt-4">
          <div className="mb-5">
            <h2 className="text-[20px] font-extrabold text-ink">شروع و پایان خوانش</h2>
            <p className="mt-1 text-[14px] leading-7 text-muted-2">
              فقط بخش دلخواه صدا پخش می‌شود؛ زمان صفحه‌ها بعد از ذخیره هماهنگ می‌ماند.
            </p>
          </div>
          <TrimEditor
            buffer={buffer}
            audioUrl={reading.audioUrl}
            start={trim.start}
            end={trim.end}
            onChange={(start, end) => setTrim({ start, end })}
          />
          <p className="mt-4 rounded-[16px] bg-fill-2 px-4 py-3 text-center text-[13px] text-muted-2">
            با برش ابتدای صدا، زمان صفحه‌ها به‌طور خودکار جابه‌جا می‌شود.
          </p>
        </div>
      </Content>
      <BottomBar>
        <div className="mx-auto w-full max-w-[1120px]">
          <CTAButton onClick={save} loading={busy}>
            {t.save}
          </CTAButton>
        </div>
      </BottomBar>
    </Screen>
  );
}
