"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileAudio,
  Mic,
  Plus,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Volume2,
} from "lucide-react";
import { clsx } from "clsx";
import { Screen, Content, Header, BackButton, Loading, Avatar, CTAButton } from "@/components/ui";
import { Banner, Num } from "@/components/forms";
import { StepRail } from "@/components/StepRail";
import { Recorder } from "@/components/Recorder";
import { TrimEditor } from "@/components/TrimEditor";
import { TimestampEditor } from "@/components/TimestampEditor";
import { BookSpreadView } from "@/components/BookSpreadView";
import { ReaderFormSheet } from "@/components/ReaderFormSheet";
import { useBook, useReaders, useCreateReader, useCreateReading } from "@/lib/hooks";
import {
  analyzePcm,
  decodeAudio,
  enhancedTrimToWav,
  type AudioEnhancementOptions,
} from "@/lib/audio";
import { shiftSpreadCues } from "@/lib/sync";
import { uploadAudioInChunks } from "@/lib/media-upload";
import { compileChildSpreads, legacyPageIndexForSpread } from "@/lib/childBook";
import { toFa } from "@/lib/persian";
import { t } from "@/lib/strings";
import type { ReaderDTO, SpreadCueDTO } from "@/lib/types";

type Mode = "record" | "import";
type AdvancedTool = "trim" | "timestamps";
const DEFAULT_ENHANCEMENT: AudioEnhancementOptions = {
  autoNormalize: true,
  noiseReduction: true,
  manualGainDb: 0,
};

/**
 * Three-stage reading flow:
 * 1) narrator + audio source, 2) listen/review with optional precise tools, 3) save/done.
 */
export default function AddReadingPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = use(params);
  const router = useRouter();
  const { data: book } = useBook(bookId);
  const { data: readers } = useReaders();
  const createReader = useCreateReader();
  const createReading = useCreateReading(bookId);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [reader, setReader] = useState<ReaderDTO | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [rawUrl, setRawUrl] = useState("");
  const [trim, setTrim] = useState({ start: 0, end: 0 });
  const [trimmedUrl, setTrimmedUrl] = useState("");
  const [finalCues, setFinalCues] = useState<SpreadCueDTO[]>([]);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [advancedTool, setAdvancedTool] = useState<AdvancedTool>("trim");
  const [readerSheet, setReaderSheet] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [enhancement, setEnhancement] =
    useState<AudioEnhancementOptions>(DEFAULT_ENHANCEMENT);
  const [enhancementBusy, setEnhancementBusy] = useState(false);
  const [previewGainDb, setPreviewGainDb] = useState(0);
  const importRef = useRef<HTMLInputElement>(null);
  const syncTimelineStartRef = useRef(0);

  const rawUrlRef = useRef("");
  const trimmedUrlRef = useRef("");
  useEffect(() => {
    return () => {
      if (rawUrlRef.current) URL.revokeObjectURL(rawUrlRef.current);
      if (trimmedUrlRef.current) URL.revokeObjectURL(trimmedUrlRef.current);
    };
  }, []);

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

  const replaceTrimmedUrl = (blob: Blob) => {
    if (trimmedUrlRef.current) URL.revokeObjectURL(trimmedUrlRef.current);
    const nextUrl = URL.createObjectURL(blob);
    trimmedUrlRef.current = nextUrl;
    setTrimmedUrl(nextUrl);
  };

  const loadRaw = async (blob: Blob, cues: SpreadCueDTO[]) => {
    setError(null);
    try {
      const buf = await decodeAudio(await blob.arrayBuffer());
      setBuffer(buf);

      if (rawUrlRef.current) URL.revokeObjectURL(rawUrlRef.current);
      const nextRawUrl = URL.createObjectURL(blob);
      rawUrlRef.current = nextRawUrl;
      setRawUrl(nextRawUrl);

      const preparedCues =
        cues.length === 1 && cues[0]?.spreadIndex === 0 && spreads.length > 1
          ? spreads.map((spread, spreadIndex) => ({
              spreadId: spread.id,
              spreadIndex,
              timeSec: Number(((buf.duration * spreadIndex) / spreads.length).toFixed(2)),
            }))
          : cues;
      setTrim({ start: 0, end: buf.duration });
      const enhanced = enhancedTrimToWav(buf, 0, buf.duration, DEFAULT_ENHANCEMENT);
      replaceTrimmedUrl(enhanced.blob);
      setEnhancement(DEFAULT_ENHANCEMENT);
      setPreviewGainDb(enhanced.appliedGainDb);
      setFinalCues(
        shiftSpreadCues(
          preparedCues,
          0,
          buf.duration,
          spreads.map((spread) => spread.id),
        ),
      );
      syncTimelineStartRef.current = 0;
      setAdvancedOpen(false);
      setAdvancedTool("trim");
      setStep(2);
    } catch {
      setError("پردازش فایل صوتی ممکن نشد. فایل دیگری را امتحان کنید.");
    }
  };

  const onImport = async (file: File | undefined) => {
    if (!file || !spreads[0]) return;
    setMode("import");
    await loadRaw(file, [{ spreadId: spreads[0].id, spreadIndex: 0, timeSec: 0 }]);
  };

  const applyTrim = () => {
    if (!buffer) return;
    const enhanced = enhancedTrimToWav(buffer, trim.start, trim.end, enhancement);
    const shifted = shiftSpreadCues(
      finalCues,
      trim.start - syncTimelineStartRef.current,
      trim.end - trim.start,
      spreads.map((spread) => spread.id),
    );
    replaceTrimmedUrl(enhanced.blob);
    setPreviewGainDb(enhanced.appliedGainDb);
    setFinalCues(shifted);
    syncTimelineStartRef.current = trim.start;
    setAdvancedTool("timestamps");
  };

  const previewEnhancement = async () => {
    if (!buffer) return;
    setEnhancementBusy(true);
    setError(null);
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
    try {
      const enhanced = enhancedTrimToWav(buffer, trim.start, trim.end, enhancement);
      replaceTrimmedUrl(enhanced.blob);
      setPreviewGainDb(enhanced.appliedGainDb);
    } catch {
      setError("ساخت پیش‌نمایش صدای بهبودیافته ممکن نشد.");
    } finally {
      setEnhancementBusy(false);
    }
  };

  const finish = async () => {
    if (!reader || !buffer || !book) return;
    setStep(3);
    setBusy(true);
    setSaved(false);
    setError(null);
    try {
      // Let the saving state paint before encoding a potentially long recording.
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      // Always render from the current handles. This guarantees uploaded audio, duration and sync
      // points describe the same trim even when the parent skips «اعمال برش».
      const { blob: blobForSave } = enhancedTrimToWav(
        buffer,
        trim.start,
        trim.end,
        enhancement,
      );
      const cuesForSave = shiftSpreadCues(
        finalCues,
        trim.start - syncTimelineStartRef.current,
        trim.end - trim.start,
        spreads.map((spread) => spread.id),
      );
      const syncPoints = cuesForSave.map((cue) => ({
        pageIndex: legacyPageIndexForSpread(cue.spreadIndex, book.pageMode, spreads),
        timeSec: cue.timeSec,
      }));
      setUploadProgress(0);
      const audioPath = await uploadAudioInChunks(blobForSave, (progress) => {
        setUploadProgress(progress.percent);
      });
      await createReading.mutateAsync({
        bookId,
        readerId: reader.id,
        durationSec: trim.end - trim.start,
        syncPoints,
        cues: cuesForSave.map(({ spreadId, timeSec }) => ({ spreadId, timeSec })),
        audioPath,
      });
      setSaved(true);
      setBusy(false);
      setUploadProgress(100);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.genericError);
      setBusy(false);
      setUploadProgress(null);
    }
  };

  const goBack = () => {
    if (step === 1) router.back();
    else if (step === 2) {
      setMode(null);
      setStep(1);
    } else if (!busy) {
      setStep(2);
    }
  };

  if (!book) {
    return (
      <Screen mode="parent" className="max-w-none!">
        <Loading />
      </Screen>
    );
  }

  const title =
    step === 1 ? "خوانش تازه" : step === 2 ? "گوش‌دادن و بررسی" : saved ? t.saved : "ذخیرهٔ خوانش";

  return (
    <Screen mode="parent" className="max-w-none!">
      <Header
        title={title}
        back={busy ? undefined : <BackButton onClick={goBack} />}
        bordered
      />
      <StepRail total={3} current={step} />

      <Content className="mx-auto w-full max-w-[1120px] pb-10">
        {error && step !== 3 && (
          <div className="mb-4">
            <Banner>{error}</Banner>
          </div>
        )}

        {step === 1 && (
          <div className="grid gap-5 py-2 md:grid-cols-[minmax(260px,0.8fr)_minmax(0,1.2fr)] md:items-start">
            <section className="rounded-[24px] bg-surface p-4 shadow-soft sm:p-5">
              <div className="mb-4">
                <h2 className="text-[18px] font-extrabold text-ink">{t.stepChooseReader}</h2>
                <p className="mt-1 text-[13px] leading-6 text-muted-2">
                  صدایی را انتخاب کنید که کودک هنگام باز کردن این قصه می‌بیند.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-2">
                {(readers ?? []).map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => setReader(item)}
                    aria-pressed={reader?.id === item.id}
                    className={clsx(
                      "flex min-h-32 flex-col items-center justify-center gap-2 rounded-[18px] bg-cream/45 p-3 transition active:scale-[0.98]",
                      reader?.id === item.id
                        ? "ring-2 ring-accent-2 ring-offset-2"
                        : "border border-hairline",
                    )}
                  >
                    <Avatar src={item.photoUrl} name={item.name} size={68} ring={reader?.id === item.id} />
                    <span className="max-w-full truncate text-[14px] font-bold text-ink">{item.name}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setReaderSheet(true)}
                  className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-[18px] border-2 border-dashed border-field-border p-3 text-accent-2 transition active:scale-[0.98]"
                >
                  <span className="grid h-[68px] w-[68px] place-items-center rounded-full bg-fill-2">
                    <Plus className="h-7 w-7" />
                  </span>
                  <span className="text-[13px] font-bold">{t.newReader}</span>
                </button>
              </div>
            </section>

            <section className="rounded-[24px] bg-surface p-4 shadow-soft sm:p-5">
              <div className="mb-4">
                <h2 className="text-[18px] font-extrabold text-ink">صدا را اضافه کنید</h2>
                <p className="mt-1 text-[13px] leading-6 text-muted-2">
                  ضبط تازه و انتخاب فایل هر دو از همین‌جا شروع می‌شوند.
                </p>
              </div>

              {!reader && (
                <div className="mb-4 rounded-[16px] bg-fill-2 px-4 py-3 text-[13px] font-bold text-tag-text">
                  اول یک راوی انتخاب کنید.
                </div>
              )}

              {mode === "record" && reader ? (
                <div>
                  <button
                    type="button"
                    onClick={() => setMode(null)}
                    className="mb-3 min-h-11 rounded-pill bg-fill-2 px-4 text-[13px] font-bold text-tag-text"
                  >
                    انتخاب روش دیگر
                  </button>
                  <Recorder spreads={spreads} onComplete={(blob, cues) => loadRaw(blob, cues)} />
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={!reader}
                    onClick={() => setMode("record")}
                    className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-[20px] bg-accent-2 p-4 text-white shadow-cta transition active:scale-[0.98] disabled:opacity-45"
                  >
                    <Mic className="h-8 w-8" />
                    <span className="text-[16px] font-extrabold">{t.recordNewAudio}</span>
                    <span className="text-[12px] font-normal text-white/85">همراه با ورق زدن زنده</span>
                  </button>
                  <button
                    type="button"
                    disabled={!reader}
                    onClick={() => importRef.current?.click()}
                    className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-[20px] border-2 border-field-border bg-surface p-4 text-ink transition active:scale-[0.98] disabled:opacity-45"
                  >
                    <FileAudio className="h-8 w-8 text-accent-2" />
                    <span className="text-[16px] font-extrabold">{t.chooseAudioFile}</span>
                    <span className="text-[12px] font-normal text-muted">از فایل‌های همین دستگاه</span>
                  </button>
                </div>
              )}
              <input
                ref={importRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => onImport(e.target.files?.[0])}
              />
            </section>
          </div>
        )}

        {step === 2 && buffer && trimmedUrl && (
          <div className="flex flex-col gap-5 py-2">
            <section className="grid gap-5 rounded-[24px] bg-surface p-4 shadow-soft sm:p-5 md:grid-cols-[260px_minmax(0,1fr)] md:items-center">
              <div className="mx-auto w-full max-w-[360px]">
                <div className="relative overflow-hidden rounded-[18px] bg-fill-2 shadow-card">
                  <BookSpreadView spread={spreads[0] ?? null} announce={false} />
                  <span className="absolute bottom-2 right-2 rounded-pill bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white">
                    <Num>{spreads.length}</Num> ورق
                  </span>
                </div>
              </div>
              <div className="min-w-0">
                <div className="mb-4">
                  <p className="text-[13px] font-bold text-accent-2">{t.withVoiceOf(reader?.name ?? "")}</p>
                  <h2 className="mt-1 text-[20px] font-extrabold text-ink sm:text-[24px]">
                    یک بار گوش کنید
                  </h2>
                  <p className="mt-2 text-[14px] leading-7 text-muted-2">
                    اگر شروع و پایان صدا خوب است، می‌توانید مستقیم ذخیره کنید.
                  </p>
                </div>
                <audio key={trimmedUrl} controls preload="metadata" src={trimmedUrl} className="w-full" dir="ltr">
                  مرورگر شما پخش صدا را پشتیبانی نمی‌کند.
                </audio>
                <div className="mt-4 flex flex-wrap gap-2 text-[12px] text-muted">
                  <span className="rounded-pill bg-fill-2 px-3 py-1.5">
                    <Num>{finalCues.length}</Num> زمان ورق
                  </span>
                  <span className="fa-num rounded-pill bg-fill-2 px-3 py-1.5">
                    {toFa((trim.end - trim.start).toFixed(1))} ثانیه
                  </span>
                </div>
              </div>
            </section>

            <section className="rounded-[24px] bg-surface p-4 shadow-soft sm:p-5">
              <div className="mb-4 flex items-start gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-fill-2 text-accent-2">
                  <Volume2 className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-[17px] font-extrabold text-ink">
                    بهبود بلندی خود فایل صوتی
                  </h2>
                  <p className="mt-1 text-[12px] leading-6 text-muted">
                    این تنظیم‌ها داخل فایل ذخیره می‌شوند و با صدای پخش دستگاه فرق دارند.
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
                    <span className="block text-[14px] font-bold text-ink">تنظیم خودکار بلندی</span>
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
                    <span className="block text-[14px] font-bold text-ink">کاهش نویز پس‌زمینه</span>
                    <span className="block text-[11px] leading-5 text-muted">
                      هوم بم و صدای محیط میان جمله‌ها را آرام‌تر می‌کند.
                    </span>
                  </span>
                </label>
              </div>

              <div className="mt-4 rounded-[16px] border border-hairline p-4">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <label htmlFor="manual-audio-gain" className="text-[14px] font-bold text-ink">
                    تقویت دستی
                  </label>
                  <output
                    htmlFor="manual-audio-gain"
                    className="fa-num rounded-pill bg-fill-2 px-3 py-1 text-[13px] font-extrabold text-accent-2"
                  >
                    {enhancement.manualGainDb > 0 ? "+" : ""}
                    {toFa(enhancement.manualGainDb)} dB
                  </output>
                </div>
                <input
                  id="manual-audio-gain"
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

              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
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
            </section>

            <section className="overflow-hidden rounded-[24px] bg-surface shadow-soft">
              <button
                type="button"
                onClick={() => setAdvancedOpen((open) => !open)}
                aria-expanded={advancedOpen}
                className="flex min-h-16 w-full items-center gap-3 px-4 text-right sm:px-5"
              >
                <span className="grid h-11 w-11 place-items-center rounded-full bg-fill-2 text-accent-2">
                  <SlidersHorizontal className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-extrabold text-ink">تنظیم دقیق</span>
                  <span className="block text-[12px] leading-6 text-muted">
                    اختیاری: برش و بهبود صدا یا اصلاح زمان ورق خوردن صفحه‌ها
                  </span>
                </span>
                {advancedOpen ? (
                  <ChevronUp className="h-5 w-5 shrink-0 text-muted" />
                ) : (
                  <ChevronDown className="h-5 w-5 shrink-0 text-muted" />
                )}
              </button>

              {advancedOpen && (
                <div className="border-t border-hairline p-4 sm:p-5">
                  <div className="mb-5 grid grid-cols-2 gap-2 rounded-[16px] bg-fill-2 p-1.5">
                    <button
                      type="button"
                      onClick={() => setAdvancedTool("trim")}
                      className={clsx(
                        "flex min-h-11 items-center justify-center gap-2 rounded-[12px] px-3 text-[13px] font-bold",
                        advancedTool === "trim" ? "bg-surface text-accent-2 shadow-soft" : "text-tag-text",
                      )}
                    >
                      <Scissors className="h-4 w-4" />
                      {t.trimAudio}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdvancedTool("timestamps")}
                      className={clsx(
                        "flex min-h-11 items-center justify-center gap-2 rounded-[12px] px-3 text-[13px] font-bold",
                        advancedTool === "timestamps"
                          ? "bg-surface text-accent-2 shadow-soft"
                          : "text-tag-text",
                      )}
                    >
                      <SlidersHorizontal className="h-4 w-4" />
                      {t.pageTimes}
                    </button>
                  </div>

                  {advancedTool === "trim" ? (
                    <div>
                      <TrimEditor
                        buffer={buffer}
                        audioUrl={rawUrl}
                        start={trim.start}
                        end={trim.end}
                        onChange={(start, end) => setTrim({ start, end })}
                      />
                      <button
                        type="button"
                        onClick={applyTrim}
                        className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-[16px] bg-fill-2 px-4 font-bold text-accent-2"
                      >
                        <Scissors className="h-5 w-5" />
                        اعمال برش و ادامه به زمان صفحه‌ها
                      </button>
                    </div>
                  ) : (
                    <TimestampEditor
                      spreads={spreads}
                      audioUrl={trimmedUrl}
                      duration={trim.end - trim.start}
                      value={finalCues}
                      onChange={setFinalCues}
                    />
                  )}
                </div>
              )}
            </section>

            <CTAButton onClick={finish} loading={busy} className="mx-auto max-w-xl">
              ذخیرهٔ خوانش
            </CTAButton>
          </div>
        )}

        {step === 3 && (
          <div className="mx-auto flex min-h-[420px] w-full max-w-2xl items-center justify-center py-6">
            <section className="w-full rounded-[28px] bg-surface p-6 text-center shadow-card sm:p-9">
              {saved ? (
                <>
                  <span className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-green-100 text-green-700">
                    <CheckCircle2 className="h-11 w-11" />
                  </span>
                  <h2 className="mt-5 font-display text-[26px] font-extrabold text-ink">خوانش ذخیره شد</h2>
                  <p className="mt-2 text-[14px] leading-7 text-muted-2">
                    حالا این صدا کنار صفحه‌های «{book.name}» آماده است.
                  </p>
                  <div className="mx-auto mt-6 grid max-w-md gap-3 sm:grid-cols-2">
                    <CTAButton onClick={() => router.replace(`/parent/b/${bookId}`)}>
                      بازگشت به قصه
                    </CTAButton>
                    <button
                      type="button"
                      onClick={() => router.replace(`/parent/b/${bookId}/readings`)}
                      className="min-h-[52px] rounded-pill border-2 border-field-border bg-surface font-bold text-ink"
                    >
                      همهٔ خوانش‌ها
                    </button>
                  </div>
                </>
              ) : busy ? (
                <>
                  <span className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-fill-2 text-accent-2">
                    <Mic className="h-10 w-10 animate-pulse" />
                  </span>
                  <h2 className="mt-5 text-[22px] font-extrabold text-ink">در حال ذخیرهٔ صدا…</h2>
                  <p className="fa-num mt-2 text-[16px] font-bold text-accent-2">
                    {uploadProgress === null ? t.loading : `${toFa(uploadProgress)}٪`}
                  </p>
                  <div className="mx-auto mt-5 h-3 max-w-md overflow-hidden rounded-full bg-fill-3" dir="ltr">
                    <div
                      className="h-full rounded-full bg-accent-2 transition-[width]"
                      style={{ width: `${uploadProgress ?? 8}%` }}
                    />
                  </div>
                </>
              ) : (
                <>
                  <Banner>{error ?? t.genericError}</Banner>
                  <div className="mx-auto mt-5 grid max-w-md gap-3 sm:grid-cols-2">
                    <CTAButton onClick={finish}>{t.retry}</CTAButton>
                    <button
                      type="button"
                      onClick={() => setStep(2)}
                      className="min-h-[52px] rounded-pill border-2 border-field-border bg-surface font-bold text-ink"
                    >
                      {t.back}
                    </button>
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </Content>

      <ReaderFormSheet
        open={readerSheet}
        onClose={() => setReaderSheet(false)}
        onSubmit={async (data) => {
          const created = await createReader.mutateAsync(data);
          setReader(created);
          setReaderSheet(false);
        }}
        saving={createReader.isPending}
      />
    </Screen>
  );
}
