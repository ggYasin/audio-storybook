"use client";

import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { BottomSheet, PhotoSheet } from "./overlays";
import { CTAButton, Avatar } from "./ui";
import { TextField, Banner } from "./forms";
import { t } from "@/lib/strings";
import type { ReaderDTO } from "@/lib/types";

/** B7 · Reader profile editor (bottom sheet): name field + avatar with a «تغییر عکس» button. */
export function ReaderFormSheet({
  open,
  onClose,
  initial,
  onSubmit,
  saving,
  error,
}: {
  open: boolean;
  onClose: () => void;
  initial?: ReaderDTO | null;
  onSubmit: (data: { name: string; file: File | null }) => void;
  saving?: boolean;
  error?: string | null;
}) {
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false);
  const objectUrlRef = useRef<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(initial?.name ?? "");
      setFile(null);
      setPreviewUrl(initial?.photoUrl ?? null);
    }
  }, [open, initial]);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, []);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const nextUrl = URL.createObjectURL(f);
    objectUrlRef.current = nextUrl;
    setFile(f);
    setPreviewUrl(nextUrl);
  };

  return (
    <>
      <BottomSheet open={open} onClose={onClose} title={initial ? t.edit : t.addReader}>
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-4 rounded-[18px] bg-cream/45 p-3">
            <Avatar src={previewUrl} name={name || "؟"} size={92} />
            <button
              type="button"
              onClick={() => setPhotoSheetOpen(true)}
              className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-[14px] bg-tag-bg px-4 text-[14px] font-bold text-tag-text"
            >
              <Camera className="h-5 w-5" />
              {t.changePhoto}
            </button>
          </div>
          <TextField
            label={t.readerName}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="بابا / مامان"
            autoFocus
          />
          {error && <Banner>{error}</Banner>}
          <CTAButton
            onClick={() => name.trim() && onSubmit({ name: name.trim(), file })}
            loading={saving}
            disabled={!name.trim()}
          >
            {t.save}
          </CTAButton>
        </div>
      </BottomSheet>
      <PhotoSheet
        open={photoSheetOpen}
        onClose={() => setPhotoSheetOpen(false)}
        aspectMode="1:1"
        onPicked={(files) => files[0] && pick(files[0])}
      />
    </>
  );
}
