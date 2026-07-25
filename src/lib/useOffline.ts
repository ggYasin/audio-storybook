"use client";

import { useEffect, useState, useCallback } from "react";
import {
  automaticallyCacheRecentBook,
  downloadBookOffline,
  downloadReadingOffline,
  getAllOfflineBooks,
  getStorageStats,
  isBookOffline,
  isReadingOffline,
  removeOfflineBook,
  removeOfflineReading,
  BookOfflineManifest,
} from "./offlineStore";

/** Cache an opened story in the background and retry quietly when connectivity returns. */
export function useAutomaticStoryCache(bookId: string) {
  useEffect(() => {
    if (!bookId) return;

    const cache = () => {
      void automaticallyCacheRecentBook(bookId);
    };
    cache();
    window.addEventListener("online", cache);
    return () => window.removeEventListener("online", cache);
  }, [bookId]);
}

export function useOfflineStatus() {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [isStandalone, setIsStandalone] = useState<boolean>(false);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    const checkStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsStandalone(!!checkStandalone);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  return { isOnline, isStandalone };
}

export function useOfflineBook(bookId: string) {
  const [isDownloaded, setIsDownloaded] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ current: number; total: number }>({ current: 0, total: 0 });

  const checkStatus = useCallback(async () => {
    if (!bookId) return;
    const offline = await isBookOffline(bookId);
    setIsDownloaded(offline);
  }, [bookId]);

  useEffect(() => {
    checkStatus();
    const handler = () => { checkStatus(); };
    window.addEventListener("offlineStoreChanged", handler);
    return () => { window.removeEventListener("offlineStoreChanged", handler); };
  }, [checkStatus]);

  const download = async () => {
    if (!bookId || isDownloading) return;
    setIsDownloading(true);
    try {
      await downloadBookOffline(bookId, (current, total) => {
        setProgress({ current, total });
      });
      setIsDownloaded(true);
    } catch (err) {
      console.error("Failed to download book for offline:", err);
      throw err;
    } finally {
      setIsDownloading(false);
    }
  };

  const remove = async () => {
    if (!bookId) return;
    await removeOfflineBook(bookId);
    setIsDownloaded(false);
  };

  return { isDownloaded, isDownloading, progress, download, remove, checkStatus };
}

export function useOfflineReading(readingId: string) {
  const [isDownloaded, setIsDownloaded] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [progress, setProgress] = useState<{ current: number; total: number }>({ current: 0, total: 0 });

  const checkStatus = useCallback(async () => {
    if (!readingId) return;
    const offline = await isReadingOffline(readingId);
    setIsDownloaded(offline);
  }, [readingId]);

  useEffect(() => {
    checkStatus();
    const handler = () => { checkStatus(); };
    window.addEventListener("offlineStoreChanged", handler);
    return () => { window.removeEventListener("offlineStoreChanged", handler); };
  }, [checkStatus]);

  const download = async () => {
    if (!readingId || isDownloading) return;
    setIsDownloading(true);
    try {
      await downloadReadingOffline(readingId, (current, total) => {
        setProgress({ current, total });
      });
      setIsDownloaded(true);
    } catch (err) {
      console.error("Failed to download reading for offline:", err);
      throw err;
    } finally {
      setIsDownloading(false);
    }
  };

  const remove = async () => {
    if (!readingId) return;
    await removeOfflineReading(readingId);
    setIsDownloaded(false);
  };

  return { isDownloaded, isDownloading, progress, download, remove, checkStatus };
}

export function useStorageStats() {
  const [stats, setStats] = useState<{
    usedBytes: number;
    quotaBytes: number;
    offlineBooksCount: number;
    books: BookOfflineManifest[];
  }>({
    usedBytes: 0,
    quotaBytes: 500 * 1024 * 1024,
    offlineBooksCount: 0,
    books: [],
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    try {
      const s = await getStorageStats();
      const books = await getAllOfflineBooks();
      setStats({
        usedBytes: s.usedBytes,
        quotaBytes: s.quotaBytes,
        offlineBooksCount: s.offlineBooksCount,
        books,
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { ...stats, isLoading, refresh };
}
