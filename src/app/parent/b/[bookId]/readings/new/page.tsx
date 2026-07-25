"use client";

import { use, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Mic, FileAudio, Plus } from "lucide-react";
import { clsx } from "clsx";
import {
  Screen,
  Content,
  Header,
  BackButton,
  Loading,
  Avatar,
  CTAButton,
  SecondaryButton,
  BottomBar,
} from "@/components/ui";
import { Banner } from "@/components/forms";
import { StepRail } from "@/components/StepRail";
import { Recorder } from "@/components/Recorder";
import { TrimEditor } from "@/components/TrimEditor";
import { TimestampEditor } from "@/components/TimestampEditor";
import { ReaderFormSheet } from "@/components/ReaderFormSheet";
import { useBook, useReaders, useCreateReader, useCreateReading } from "@/lib/hooks";
import { decodeAudio, trimToWav } from "@/lib/audio";
import { shiftSyncPoints } from "@/lib/sync";
import { uploadAudioInChunks } from "@/lib/media-upload";
import { toFa } from "@/lib/persian";
import { t } from "@/lib/strings";
import type { ReaderDTO, SyncPointDTO } from "@/lib/types";

type Mode = "record" | "import";

/** B5 · Add-reading flow: راوی → منبع → (ضبط) → برش → زمان صفحه‌ها. Step ۱ on the right. */
export default function AddReadingPage({ params }: { params: Promise<{ bookId: string }> }) {
  const { bookId } = use(params);
  const router = useRouter();
  const { data: book } = useBook(bookId);
  const { data: readers } = useReaders();
  const createReader = useCreateReader();
  const createReading = useCreateReading(bookId);

  const [step, setStep] = useState(1);
  const [reader, setReader] = useState<ReaderDTO | null>(null);
  const [mode, setMode] = useState<Mode | null>(null);
  const [buffer, setBuffer] = useState<AudioBuffer | null>(null);
  const [rawUrl, setRawUrl] = useState<string>("");
  const [liveSync, setLiveSync] = useState<SyncPointDTO[]>([{ pageIndex: 0, timeSec: 0 }]);
  const [trim, setTrim] = useState({ start: 0, end: 0 });
  const [trimmedUrl, setTrimmedUrl] = useState<string>("");
  const [trimmedBlob, setTrimmedBlob] = useState<Blob | null>(null);
  const [finalSync, setFinalSync] = useState<SyncPointDTO[]>([]);
  const [readerSheet, setReaderSheet] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  // Track object URLs so we can revoke the previous one on re-record/re-trim and on unmount
  const rawUrlRef = useRef<string>("");
  const trimmedUrlRef = useRef<string>("");
  useEffect(() => {
    return () => {
      if (rawUrlRef.current) URL.revokeObjectURL(rawUrlRef.current);
      if (trimmedUrlRef.current) URL.revokeObjectURL(trimmedUrlRef.current);
    };
  }, []);

  const pages = book?.pages ?? [];

  const loadRaw = async (blob: Blob, sync: SyncPointDTO[]) => {
    setError(null);
    try {
      const buf = await decodeAudio(await blob.arrayBuffer());
      setBuffer(buf);
      if (rawUrlRef.current) URL.revokeObjectURL(rawUrlRef.current);
      const url = URL.createObjectURL(blob);
      rawUrlRef.current = url;
      setRawUrl(url);
      setLiveSync(sync);
      setTrim({ start: 0, end: buf.duration });
      setStep(4);
    } catch {
      setError("پردازش فایل صوتی ممکن نشد. فایل دیگری را امتحان کنید.");
    }
  };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    setMode("import");
    await loadRaw(file, [{ pageIndex: 0, timeSec: 0 }]);
  };

  // Leaving trim: cut the WAV and shift live sync points relative to the new start.
  const confirmTrim = () => {
    if (!buffer) return;
    const blob = trimToWav(buffer, trim.start, trim.end);
    setTrimmedBlob(blob);
    if (trimmedUrlRef.current) URL.revokeObjectURL(trimmedUrlRef.current);
    const url = URL.createObjectURL(blob);
    trimmedUrlRef.current = url;
    setTrimmedUrl(url);
    const shifted = shiftSyncPoints(liveSync, trim.start, trim.end - trim.start, pages.length);
    setFinalSync(shifted);
    setStep(5);
  };

  const finish = async () => {
    if (!reader || !trimmedBlob) return;
    setBusy(true);
    setError(null);
    try {
      setUploadProgress(0);

      // 1. Upload audio in small 4MB chunks to prevent request body truncation & proxy timeouts
      const audioPath = await uploadAudioInChunks(trimmedBlob, (p) => {
        setUploadProgress(p.percent);
      });

      // 2. Post small JSON payload with audioPath and sync points
      const duration = trim.end - trim.start;
      await createReading.mutateAsync({
        bookId,
        readerId: reader.id,
        durationSec: duration,
        syncPoints: finalSync,
        audioPath,
      });

      router.replace(`/parent/b/${bookId}/readings`);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.genericError);
      setBusy(false);
      setUploadProgress(null);
    }
  };

  const stepTitle =
    step === 1
      ? t.stepChooseReader
      : step === 2
        ? t.stepAudioSource
        : step === 3
          ? t.stepRecord
          : step === 4
            ? t.stepTrim
            : t.stepTimestamps;

  const goBack = () => {
    if (step === 1) router.back();
    else if (step === 4 && mode === "import") setStep(2);
    else setStep(step - 1);
  };

  if (!book) {
    return (
      <Screen mode="parent">
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen mode="parent">
      <Header title={stepTitle} back={<BackButton onClick={goBack} />} bordered />
      <StepRail total={5} current={step} />

      <Content>
        {error && <div className="mb-3"><Banner>{error}</Banner></div>}

        {/* Step 1 — choose reader */}
        {step === 1 && (
          <div className="grid grid-cols-2 gap-4 pt-2">
            {(readers ?? []).map((r) => (
              <button
                key={r.id}
                onClick={() => setReader(r)}
                className={clsx(
                  "flex flex-col items-center gap-2 rounded-card bg-surface p-4 shadow-soft active:scale-[0.98]",
                  reader?.id === r.id && "ring-2 ring-accent-2",
                )}
              >
                <Avatar src={r.photoUrl} name={r.name} size={72} ring={reader?.id === r.id} />
                <span className="text-[15px] font-bold text-ink">{r.name}</span>
              </button>
            ))}
            <button
              onClick={() => setReaderSheet(true)}
              className="flex flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed border-field-border p-4 text-accent-2 active:scale-[0.98]"
            >
              <span className="grid h-[72px] w-[72px] place-items-center rounded-full bg-fill-2">
                <Plus className="h-8 w-8" />
              </span>
              <span className="text-[14px] font-bold">{t.newReader}</span>
            </button>
          </div>
        )}

        {/* Step 2 — audio source */}
        {step === 2 && (
          <div className="flex flex-col gap-4 pt-4">
            <button
              onClick={() => {
                setMode("record");
                setStep(3);
              }}
              className="hcta flex h-24 flex-col items-center justify-center gap-1 rounded-card"
            >
              <Mic className="h-8 w-8" />
              <span className="text-[17px] font-extrabold">{t.recordNewAudio}</span>
            </button>
            <button
              onClick={() => importRef.current?.click()}
              className="flex h-24 flex-col items-center justify-center gap-1 rounded-card border-2 border-field-border bg-surface text-ink active:scale-[0.99]"
            >
              <FileAudio className="h-8 w-8 text-accent-2" />
              <span className="text-[17px] font-extrabold">{t.chooseAudioFile}</span>
            </button>
            <input
              ref={importRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => onImport(e.target.files?.[0])}
            />
          </div>
        )}

        {/* Step 3 — record + live tag */}
        {step === 3 && (
          <Recorder pages={pages} onComplete={(blob, sync) => loadRaw(blob, sync)} />
        )}

        {/* Step 4 — trim */}
        {step === 4 && buffer && (
          <div className="pt-4">
            <TrimEditor
              buffer={buffer}
              audioUrl={rawUrl}
              start={trim.start}
              end={trim.end}
              onChange={(start, end) => setTrim({ start, end })}
            />
          </div>
        )}

        {/* Step 5 — timestamps */}
        {step === 5 && trimmedUrl && (
          <div className="pt-2">
            <TimestampEditor
              pages={pages}
              audioUrl={trimmedUrl}
              duration={trim.end - trim.start}
              value={finalSync}
              onChange={setFinalSync}
            />
          </div>
        )}
      </Content>

      {/* Footer navigation */}
      <BottomBar>
        {step === 1 && (
          <CTAButton disabled={!reader} onClick={() => setStep(2)}>
            {t.stepAudioSource}
          </CTAButton>
        )}
        {step === 4 && buffer && <CTAButton onClick={confirmTrim}>{t.stepTimestamps}</CTAButton>}
        {step === 5 && (
          <CTAButton onClick={finish} loading={busy}>
            {uploadProgress !== null
              ? `${t.save} (${toFa(uploadProgress)}٪)`
              : t.save}
          </CTAButton>
        )}
        {(step === 2 || step === 3) && (
          <SecondaryButton onClick={goBack}>{t.back}</SecondaryButton>
        )}
      </BottomBar>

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
