"use client";

import { Download, Check, Trash2, Loader2 } from "lucide-react";
import { useOfflineBook, useOfflineReading } from "@/lib/useOffline";
import { t } from "@/lib/strings";
import { toFa } from "@/lib/persian";

export function BookDownloadButton({ bookId }: { bookId: string }) {
  const { isDownloaded, isDownloading, progress, download, remove } = useOfflineBook(bookId);

  if (isDownloading) {
    const percent = progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0;
    return (
      <div className="flex items-center gap-2 rounded-pill bg-fill px-3 py-1.5 text-[13px] font-bold text-accent-2">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>{t.downloading} ({toFa(percent)}٪)</span>
      </div>
    );
  }

  if (isDownloaded) {
    return (
      <div className="flex items-center gap-1.5">
        <span className="flex items-center gap-1 rounded-pill bg-emerald-50 px-3 py-1.5 text-[13px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200">
          <Check className="h-4 w-4" />
          <span>{t.downloaded}</span>
        </span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            if (confirm(t.confirmRemoveDownload)) void remove();
          }}
          className="grid h-8 w-8 place-items-center rounded-full bg-fill text-muted hover:text-danger-text active:scale-95"
          title={t.removeDownload}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        download().catch(() => { /* logged in hook */ });
      }}
      className="flex items-center gap-1.5 rounded-pill bg-fill px-3 py-1.5 text-[13px] font-bold text-ink hover:bg-fill-2 active:scale-95 transition-transform"
    >
      <Download className="h-4 w-4 text-accent-2" />
      <span>{t.downloadForOffline}</span>
    </button>
  );
}

export function ReadingDownloadButton({ readingId }: { readingId: string }) {
  const { isDownloaded, isDownloading, download, remove } = useOfflineReading(readingId);

  if (isDownloading) {
    return (
      <div className="grid h-9 w-9 place-items-center rounded-full bg-fill text-accent-2">
        <Loader2 className="h-4.5 w-4.5 animate-spin" />
      </div>
    );
  }

  if (isDownloaded) {
    return (
      <button
        onClick={(e) => {
          e.stopPropagation();
          if (confirm(t.confirmRemoveDownload)) void remove();
        }}
        className="grid h-9 w-9 place-items-center rounded-full bg-emerald-100 text-emerald-700 active:scale-95"
        title={t.downloaded}
      >
        <Check className="h-5 w-5" />
      </button>
    );
  }

  return (
    <button
      onClick={(e) => {
        e.stopPropagation();
        download().catch(() => { /* logged in hook */ });
      }}
      className="grid h-9 w-9 place-items-center rounded-full bg-fill text-muted hover:text-accent-2 active:scale-95"
      title={t.downloadForOffline}
    >
      <Download className="h-5 w-5" />
    </button>
  );
}
