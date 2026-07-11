"use client";

import { useEffect, useRef, useState } from "react";
import { Camera } from "lucide-react";
import { BottomSheet } from "./overlays";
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
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setName(initial?.name ?? "");
      setFile(null);
      setPreviewUrl(initial?.photoUrl ?? null);
    }
  }, [open, initial]);

  const pick = (f: File | undefined) => {
    if (!f) return;
    setFile(f);
    setPreviewUrl(URL.createObjectURL(f));
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={initial ? t.edit : t.addReader}>
      <div className="flex flex-col items-center gap-4">
        <div className="flex flex-col items-center gap-2">
          <Avatar src={previewUrl} name={name || "؟"} size={88} />
          <button
            onClick={() => fileRef.current?.click()}
            className="flex items-center gap-1.5 rounded-pill bg-tag-bg px-3 py-1.5 text-[13px] font-bold text-tag-text"
          >
            <Camera className="h-4 w-4" />
            {t.changePhoto}
          </button>
        </div>
        <TextField
          label={t.readerName}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="بابا / مامان"
          className="text-center"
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
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => pick(e.target.files?.[0])}
      />
    </BottomSheet>
  );
}
