"use client";

import { clsx } from "clsx";
import { Camera, ImageIcon, X } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { CTAButton, SecondaryButton } from "./ui";
import { PhotoEditorModal, type AspectRatioMode } from "./PhotoEditorModal";
import { preloadDocumentScanner } from "@/lib/document-scanner";
import { t } from "@/lib/strings";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keep keyboard focus inside an open surface, close on Escape, lock background scrolling, and
 * return focus to the control that opened it. This is shared by sheets and confirmation dialogs.
 */
function useModalFocus(
  open: boolean,
  onClose: () => void,
  panelRef: RefObject<HTMLDivElement | null>,
) {
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    const previousFocus = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusFrame = window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const preferred = panel.querySelector<HTMLElement>("[autofocus]");
      const first = panel.querySelector<HTMLElement>(FOCUSABLE);
      (preferred ?? first ?? panel).focus({ preventScroll: true });
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;

      const panel = panelRef.current;
      if (!panel) return;
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) => element.offsetParent !== null,
      );
      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus({ preventScroll: true });
    };
  }, [open, panelRef]);
}

/** Dimmed backdrop + a phone sheet that becomes a roomy tablet dialog. */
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
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useModalFocus(open, onClose, panelRef);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-8">
      <div
        aria-hidden="true"
        onMouseDown={onClose}
        className="absolute inset-0 animate-fade-in bg-black/45 backdrop-blur-[2px]"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-label={title ? undefined : t.appTitle}
        tabIndex={-1}
        className="animate-sheet-up relative z-10 max-h-[92dvh] w-full overflow-y-auto overscroll-contain rounded-t-[28px] bg-surface p-5 shadow-sheet outline-none md:max-w-[640px] md:animate-pop-in md:rounded-[30px] md:p-7"
        style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
      >
        {title ? (
          <div
            aria-hidden="true"
            className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-fill-3 md:hidden"
          />
        ) : (
          <div className="mb-3 grid min-h-12 grid-cols-[3rem_1fr_3rem] items-center">
            <span aria-hidden="true" />
            <span
              aria-hidden="true"
              className="mx-auto h-1.5 w-10 rounded-full bg-fill-3 md:hidden"
            />
            <button
              type="button"
              onClick={onClose}
              aria-label={t.cancel}
              className="grid h-12 w-12 place-items-center rounded-full bg-fill-2 text-ink transition-colors hover:bg-fill-3"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        )}
        {title && (
          <div className="mb-4 flex items-center justify-between">
            <h2 id={titleId} className="text-lg font-bold text-ink md:text-xl">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t.cancel}
              className="grid h-12 w-12 place-items-center rounded-full bg-fill-2 text-ink transition-colors hover:bg-fill-3"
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
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const messageId = useId();
  useModalFocus(open, onCancel, panelRef);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center p-5 md:p-8">
      <div
        aria-hidden="true"
        onMouseDown={onCancel}
        className="absolute inset-0 animate-fade-in bg-black/50 backdrop-blur-[2px]"
      />
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        tabIndex={-1}
        className="animate-pop-in relative z-10 w-full max-w-[380px] rounded-[26px] bg-surface p-6 text-center shadow-card outline-none md:max-w-[440px] md:p-7"
      >
        <h2 id={titleId} className="mb-2 text-lg font-bold text-ink md:text-xl">
          {title}
        </h2>
        <p id={messageId} className="mb-5 text-[15px] leading-relaxed text-muted-2">
          {message}
        </p>
        {/* RTL-mirrored: destructive action at the left end. flex-row-reverse puts confirm at left. */}
        <div className="flex flex-row-reverse gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-12 flex-1 rounded-pill border-2 border-field-border bg-surface px-4 py-2 font-bold text-ink"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            aria-busy={loading || undefined}
            className={clsx(
              "min-h-12 flex-1 rounded-pill px-4 py-2 font-bold text-white disabled:cursor-not-allowed disabled:opacity-60",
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
  aspectMode = "free",
}: {
  open: boolean;
  onClose: () => void;
  onPicked: (files: File[]) => void;
  multiple?: boolean;
  aspectMode?: AspectRatioMode;
}) {
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const [pendingQueue, setPendingQueue] = useState<File[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [accumulated, setAccumulated] = useState<File[]>([]);

  useEffect(() => {
    if (!open) {
      setPendingQueue([]);
      setCurrentIndex(-1);
      setAccumulated([]);
      return;
    }
    // Fetch the OpenCV runtime while the parent is still choosing a source, so page detection
    // starts the moment the photo arrives instead of after a 13MB download.
    preloadDocumentScanner();
  }, [open]);

  const handle = (inputEl: HTMLInputElement | null) => {
    const list = inputEl?.files;
    if (list && list.length > 0) {
      const files = Array.from(list);
      setPendingQueue(files);
      setAccumulated([]);
      setCurrentIndex(0);
    }
    if (inputEl) {
      inputEl.value = "";
    }
  };

  const handleEditedConfirm = (editedFile: File) => {
    const nextAcc = [...accumulated, editedFile];
    if (currentIndex + 1 < pendingQueue.length) {
      setAccumulated(nextAcc);
      setCurrentIndex(currentIndex + 1);
    } else {
      onPicked(nextAcc);
      setPendingQueue([]);
      setCurrentIndex(-1);
      setAccumulated([]);
      onClose();
    }
  };

  const currentEditingFile =
    currentIndex >= 0 && currentIndex < pendingQueue.length
      ? pendingQueue[currentIndex]
      : null;

  return (
    <>
      <BottomSheet open={open && !currentEditingFile} onClose={onClose}>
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
          className="hidden"
          onChange={(e) => handle(e.currentTarget)}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          multiple={multiple}
          className="hidden"
          onChange={(e) => handle(e.currentTarget)}
        />
      </BottomSheet>

      <PhotoEditorModal
        open={Boolean(currentEditingFile)}
        file={currentEditingFile}
        initialAspect={aspectMode}
        queuePosition={
          pendingQueue.length > 1 && currentIndex >= 0
            ? { current: currentIndex + 1, total: pendingQueue.length }
            : undefined
        }
        onClose={() => {
          setPendingQueue([]);
          setCurrentIndex(-1);
          setAccumulated([]);
          onClose();
        }}
        onConfirm={handleEditedConfirm}
      />
    </>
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
    <div className="grid flex-1 place-items-center px-6 py-12 text-center md:px-10 md:py-20">
      <div className="max-w-md">
        <div className="mx-auto mb-5 grid h-24 w-24 place-items-center rounded-full bg-fill-2 text-accent-2 md:h-28 md:w-28">
          {icon}
        </div>
        <h2 className="mb-2 text-xl font-bold text-ink md:text-2xl">{title}</h2>
        {hint && (
          <p className="mb-6 text-[15px] leading-relaxed text-muted-2 md:text-base">{hint}</p>
        )}
        {action}
      </div>
    </div>
  );
}
