"use client";

import { useState } from "react";
import { HardDrive, Trash2, BookOpen } from "lucide-react";
import { Screen, Content, Header, BackButton, Loading } from "@/components/ui";
import { EmptyState, ConfirmDialog } from "@/components/overlays";
import { BookCover } from "@/components/BookCover";
import { useStorageStats } from "@/lib/useOffline";
import { removeOfflineBook } from "@/lib/offlineStore";
import { formatBytes, formatCount } from "@/lib/persian";
import { t } from "@/lib/strings";

export default function DownloadsPage() {
  const { usedBytes, quotaBytes, books, isLoading, refresh } = useStorageStats();
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleClearBook = async (id: string) => {
    setDeletingId(id);
    try {
      await removeOfflineBook(id);
      await refresh();
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearAll = async () => {
    setDeletingId("all");
    try {
      for (const b of books) {
        await removeOfflineBook(b.id);
      }
      await refresh();
    } finally {
      setDeletingId(null);
      setConfirmClearAll(false);
    }
  };

  const usedPercentage = Math.min(100, Math.round((usedBytes / (quotaBytes || 1)) * 100));

  return (
    <Screen mode="parent" className="max-w-none!">
      <Header title={t.manageDownloads} back={<BackButton href="/parent/settings" />} bordered />
      <Content className="mx-auto flex w-full max-w-[1040px] flex-col gap-5 pb-10">
        {/* Storage Bar Card */}
        <div className="mt-2 rounded-[22px] bg-surface p-5 shadow-soft">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-ink">
              <HardDrive className="h-5 w-5 text-accent-2" />
              <span className="font-display text-[16px] font-bold">{t.storageUsed}</span>
            </div>
            <span className="fa-num text-[13px] font-bold text-muted">
              {formatBytes(usedBytes)} / {formatBytes(quotaBytes)}
            </span>
          </div>

          <div className="mb-3 h-3 w-full overflow-hidden rounded-full bg-fill">
            <div
              className="h-full bg-accent-2 transition-all duration-300 rounded-full"
              style={{ width: `${Math.max(usedPercentage, usedBytes > 0 ? 3 : 0)}%` }}
            />
          </div>

          <div className="flex justify-between text-[12px] text-muted">
            <span>{t.offlineReady}</span>
            <span>{formatCount(books.length, "book")}</span>
          </div>
        </div>

        {/* Downloads List */}
        {isLoading ? (
          <Loading />
        ) : books.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-11 w-11" />}
            title={t.emptyNoDownloads}
            hint={t.emptyNoDownloadsHint}
          />
        ) : (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between px-1">
              <span className="font-display text-[15px] font-bold text-ink">{t.manageDownloads}</span>
              <button
                onClick={() => setConfirmClearAll(true)}
                className="text-[13px] font-bold text-danger-text hover:underline"
              >
                {t.deleteAll}
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
            {books.map((b) => (
              <article key={b.id} className="flex min-h-24 items-center justify-between gap-3 rounded-[22px] bg-surface p-4 shadow-soft">
                <BookCover id={b.id} name={b.name} coverUrl={b.coverUrl} width={50} height={70} />
                <div className="flex-1 min-w-0">
                  <h4 className="font-display text-[16px] font-bold text-ink truncate">{b.name}</h4>
                  <p className="text-[12px] text-muted truncate">
                    {formatCount(b.pageCount, "page")} · {formatBytes(b.sizeBytes)}
                  </p>
                </div>
                <button
                  disabled={deletingId === b.id}
                  onClick={() => handleClearBook(b.id)}
                  className="grid h-12 w-12 place-items-center rounded-full bg-danger-bg text-danger-text transition active:scale-95 disabled:opacity-50"
                  title={t.removeDownload}
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              </article>
            ))}
            </div>
          </div>
        )}
      </Content>

      <ConfirmDialog
        open={confirmClearAll}
        title={t.manageDownloads}
        message={t.confirmRemoveAllDownloads}
        confirmLabel={t.delete}
        loading={deletingId === "all"}
        onCancel={() => setConfirmClearAll(false)}
        onConfirm={handleClearAll}
      />
    </Screen>
  );
}
