"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Volume2 } from "lucide-react";
import { Screen, Content, Header, BackButton, Loading, BottomBar, CTAButton } from "@/components/ui";
import { Banner } from "@/components/forms";
import { TrimEditor } from "@/components/TrimEditor";
import { useBook, useReading, useRetrimReading } from "@/lib/hooks";
import {
  analyzePcm,
  decodeAudio,
  enhancedTrimToWav,
  type AudioEnhancementOptions,
} from "@/lib/audio";
import { shiftSpreadCues } from "@/lib/sync";
import {
  compileChildSpreads,
  compileSpreadCues,
  legacyPageIndexForSpread,
} from "@/lib/childBook";
import { toFa } from "@/lib/persian";
import { t } from "@/lib/strings";

const DEFAULT_ENHANCEMENT: AudioEnhancementOptions = {
  autoNormalize: true,
  noiseReduction: true,
  manualGainDb: 0,
};

/** Re-trim and permanently enhance an existing reading while keeping page sync aligned. */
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
  const [enhancement, setEnhancement] =
    useState<AudioEnhancementOptions>(DEFAULT_ENHANCEMENT);
  const [enhancementBusy, setEnhancementBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewGainDb, setPreviewGainDb] = useState(0);
  const previewUrlRef = useRef("");
  const spreads = useMemo(() => (book ? compileChildSpreads(book) : []), [book]);

  const currentAnalysis = useMemo(() => {
    if (!buffer) return null;
    const startFrame = Math.max(0, Math.floor(trim.start * buffer.sampleRate));
    const endFrame = Math.min(buffer.length, Math.floor(trim.end * buffer.sampleRate));
    return analyzePcm(
      buffer.getChannelData(0).subarray(startFrame, endFrame),
      buffer.sampleRate,
    );
  }, [buffer, trim.end, trim.start]);

  const replacePreviewUrl = (blob: Blob) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const nextUrl = URL.createObjectURL(blob);
    previewUrlRef.current = nextUrl;
    setPreviewUrl(nextUrl);
  };

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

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
          const enhanced = enhancedTrimToWav(
            buf,
            0,
            buf.duration,
            DEFAULT_ENHANCEMENT,
          );
          replacePreviewUrl(enhanced.blob);
          setPreviewGainDb(enhanced.appliedGainDb);
        }
      } catch {
        if (!cancelled) setError("بارگذاری صدا ممکن نشد.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reading, buffer]);

  const previewEnhancement = async () => {
    if (!buffer) return;
    setEnhancementBusy(true);
    setError(null);
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    try {
      const enhanced = enhancedTrimToWav(
        buffer,
        trim.start,
        trim.end,
        enhancement,
      );
      replacePreviewUrl(enhanced.blob);
      setPreviewGainDb(enhanced.appliedGainDb);
    } catch {
      setError("ساخت پیش‌نمایش صدای بهبودیافته ممکن نشد.");
    } finally {
      setEnhancementBusy(false);
    }
  };

  const save = async () => {
    if (!buffer || !reading || !book) return;
    setBusy(true);
    setError(null);
    try {
      const { blob } = enhancedTrimToWav(
        buffer,
        trim.start,
        trim.end,
        enhancement,
      );
      const duration = trim.end - trim.start;
      const currentCues = compileSpreadCues(reading, spreads, book.pageMode);
      const shiftedCues = shiftSpreadCues(
        currentCues,
        trim.start,
        duration,
        spreads.map((spread) => spread.id),
      );
      const shifted = shiftedCues.map((cue) => ({
        pageIndex: legacyPageIndexForSpread(cue.spreadIndex, book.pageMode, spreads),
        timeSec: cue.timeSec,
      }));
      const fd = new FormData();
      fd.append("audio", blob, "reading.wav");
      fd.append("durationSec", String(duration));
      fd.append("syncPoints", JSON.stringify(shifted));
      fd.append(
        "cues",
        JSON.stringify(shiftedCues.map(({ spreadId, timeSec }) => ({ spreadId, timeSec }))),
      );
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

        <section className="mt-5 rounded-[24px] bg-surface p-4 shadow-soft sm:p-5">
          <div className="mb-4 flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-fill-2 text-accent-2">
              <Volume2 className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[17px] font-extrabold text-ink">
                بهبود بلندی خود فایل صوتی
              </h2>
              <p className="mt-1 text-[12px] leading-6 text-muted">
                پس از ذخیره، فایل بهبودیافته جایگزین صدای فعلی این خوانش می‌شود.
              </p>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-[16px] bg-cream/55 px-4">
              <input
                type="checkbox"
                checked={enhancement.autoNormalize}
                onChange={(event) =>
                  setEnhancement((current) => ({
                    ...current,
                    autoNormalize: event.target.checked,
                  }))
                }
                className="h-5 w-5 accent-[var(--color-accent-2)]"
              />
              <span className="min-w-0">
                <span className="block text-[14px] font-bold text-ink">
                  تنظیم خودکار بلندی
                </span>
                <span className="block text-[11px] leading-5 text-muted">
                  صدای آرام را تا سطح مناسب گفتار تقویت می‌کند.
                </span>
              </span>
            </label>
            <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-[16px] bg-cream/55 px-4">
              <input
                type="checkbox"
                checked={enhancement.noiseReduction}
                onChange={(event) =>
                  setEnhancement((current) => ({
                    ...current,
                    noiseReduction: event.target.checked,
                  }))
                }
                className="h-5 w-5 accent-[var(--color-accent-2)]"
              />
              <span className="min-w-0">
                <span className="block text-[14px] font-bold text-ink">
                  کاهش نویز پس‌زمینه
                </span>
                <span className="block text-[11px] leading-5 text-muted">
                  هوم بم و صدای محیط میان جمله‌ها را آرام‌تر می‌کند.
                </span>
              </span>
            </label>
          </div>

          <div className="mt-4 rounded-[16px] border border-hairline p-4">
            <div className="mb-2 flex items-center justify-between gap-3">
              <label htmlFor="existing-audio-gain" className="text-[14px] font-bold text-ink">
                تقویت دستی
              </label>
              <output
                htmlFor="existing-audio-gain"
                className="fa-num rounded-pill bg-fill-2 px-3 py-1 text-[13px] font-extrabold text-accent-2"
              >
                {enhancement.manualGainDb > 0 ? "+" : ""}
                {toFa(enhancement.manualGainDb)} dB
              </output>
            </div>
            <input
              id="existing-audio-gain"
              type="range"
              min={-6}
              max={12}
              step={1}
              value={enhancement.manualGainDb}
              onChange={(event) =>
                setEnhancement((current) => ({
                  ...current,
                  manualGainDb: Number(event.target.value),
                }))
              }
              className="seek w-full"
              dir="ltr"
              aria-label="تقویت دستی فایل صوتی"
            />
            <div className="fa-num mt-1 flex justify-between text-[11px] text-muted" dir="ltr">
              <span>−6 dB</span>
              <span>0</span>
              <span>+12 dB</span>
            </div>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-[auto_minmax(0,1fr)] md:items-center">
            <button
              type="button"
              onClick={previewEnhancement}
              disabled={enhancementBusy}
              className="flex min-h-12 items-center justify-center gap-2 rounded-[16px] bg-fill-2 px-5 text-[14px] font-bold text-accent-2 disabled:opacity-55"
            >
              <Sparkles className="h-5 w-5" />
              {enhancementBusy ? "در حال ساخت…" : "ساخت پیش‌نمایش بهبودیافته"}
            </button>
            <p className="fa-num text-[12px] leading-6 text-muted">
              {currentAnalysis
                ? `سطح فایل ${toFa(currentAnalysis.rmsDb)} dB · تقویت پیش‌نمایش ${previewGainDb > 0 ? "+" : ""}${toFa(previewGainDb)} dB`
                : null}
            </p>
          </div>

          {previewUrl && (
            <audio
              key={previewUrl}
              controls
              preload="metadata"
              src={previewUrl}
              className="mt-4 w-full"
              dir="ltr"
            >
              مرورگر شما پخش صدا را پشتیبانی نمی‌کند.
            </audio>
          )}
        </section>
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
