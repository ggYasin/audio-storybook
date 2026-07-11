"use client";

import { clsx } from "clsx";
import { Camera, ImageIcon, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { CTAButton, SecondaryButton } from "./ui";
import { t } from "@/lib/strings";

/** Dimmed backdrop + a sheet that slides up from the bottom (design.md §5.2/§5.4). */
export function BottomSheet({
  open,
  onClose,
  children,
  title,
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  title?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal>
      <button
        aria-label={t.cancel}
        onClick={onClose}
        className="absolute inset-0 animate-fade-in bg-black/40"
      />
      <div className="animate-sheet-up relative z-10 w-full max-w-[480px] rounded-t-[28px] bg-surface p-5 shadow-sheet">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-fill-3" />
        {title && (
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-bold text-ink">{title}</h2>
            <button
              onClick={onClose}
              aria-label={t.cancel}
              className="grid h-9 w-9 place-items-center rounded-full bg-fill-2 text-ink"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

/**
 * Confirm dialog (C2): centered modal naming exactly what's lost. Destructive «حذف» sits at the
 * LEFT end (RTL-mirrored), «انصراف» to its right.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = t.delete,
  onConfirm,
  onCancel,
  danger = true,
  loading = false,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
  loading?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center p-6" role="dialog" aria-modal>
      <button aria-label={t.cancel} onClick={onCancel} className="absolute inset-0 animate-fade-in bg-black/45" />
      <div className="animate-pop-in relative z-10 w-full max-w-[340px] rounded-[24px] bg-surface p-5 text-center shadow-card">
        <h2 className="mb-2 text-lg font-bold text-ink">{title}</h2>
        <p className="mb-5 text-[15px] leading-relaxed text-muted-2">{message}</p>
        {/* RTL-mirrored: destructive action at the left end. flex-row-reverse puts confirm at left. */}
        <div className="flex flex-row-reverse gap-3">
          <button
            onClick={onCancel}
            className="h-12 flex-1 rounded-pill border-2 border-field-border bg-surface font-bold text-ink"
          >
            {t.cancel}
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className={clsx(
              "h-12 flex-1 rounded-pill font-bold text-white disabled:opacity-60",
              danger ? "bg-danger-text" : "hcta",
            )}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Photo sheet (C1): reusable bottom sheet offering camera / gallery. Reused for cover, pages,
 * profile photos. `multiple` allows selecting many page images at once.
 */
export function PhotoSheet({
  open,
  onClose,
  onPicked,
  multiple = false,
}: {
  open: boolean;
  onClose: () => void;
  onPicked: (files: File[]) => void;
  multiple?: boolean;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const handle = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    onPicked(Array.from(list));
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={onClose}>
      <div className="flex flex-col gap-3">
        <CTAButton onClick={() => cameraRef.current?.click()}>
          <Camera className="h-5 w-5" />
          {t.takePhoto}
        </CTAButton>
        <SecondaryButton onClick={() => galleryRef.current?.click()}>
          <ImageIcon className="h-5 w-5" />
          {t.chooseFromGallery}
        </SecondaryButton>
      </div>
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple={multiple}
        className="hidden"
        onChange={(e) => handle(e.target.files)}
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        multiple={multiple}
        className="hidden"
        onChange={(e) => handle(e.target.files)}
      />
    </BottomSheet>
  );
}

/** Empty state (C3): soft round illustration slot + title + hint + optional action. */
export function EmptyState({
  icon,
  title,
  hint,
  action,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="grid flex-1 place-items-center px-8 py-16 text-center">
      <div>
        <div className="mx-auto mb-5 grid h-24 w-24 place-items-center rounded-full bg-fill-2 text-accent-2">
          {icon}
        </div>
        <h2 className="mb-2 text-xl font-bold text-ink">{title}</h2>
        {hint && <p className="mb-6 text-[15px] leading-relaxed text-muted-2">{hint}</p>}
        {action}
      </div>
    </div>
  );
}
