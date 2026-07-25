import { deleteDB, openDB, DBSchema, IDBPDatabase } from "idb";
import type { BookDetailDTO, ReadingDetailDTO } from "./types";

const DB_NAME = "qeseh-offline";
const DB_VERSION = 1;
export const MEDIA_CACHE_NAME = "offline-media-v1";
export const API_CACHE_NAME = "api-data-v1";

/** Notify UI hooks that offline store data changed. */
function notifyChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("offlineStoreChanged"));
  }
}

export interface BookOfflineManifest {
  id: string;
  name: string;
  coverUrl: string | null;
  groupId: string;
  groupName: string;
  groupTheme: string;
  pageCount: number;
  bookDetail: BookDetailDTO;
  downloadedAt: number;
  /** Last full validation/download time; absent on older manifests so they are revalidated. */
  cachedAt?: number;
  sizeBytes: number;
}

export interface ReadingOfflineManifest {
  id: string;
  bookId: string;
  readerName: string;
  readerPhotoUrl: string | null;
  audioUrl: string;
  durationSec: number;
  readingDetail: ReadingDetailDTO;
  downloadedAt: number;
  sizeBytes: number;
}

interface QesehOfflineDB extends DBSchema {
  books: {
    key: string;
    value: BookOfflineManifest;
  };
  readings: {
    key: string;
    value: ReadingOfflineManifest;
    indexes: { "by-book": string };
  };
}

let dbPromise: Promise<IDBPDatabase<QesehOfflineDB>> | null = null;
const automaticDownloads = new Map<string, Promise<BookOfflineManifest | null>>();
let privateCacheDisabled = false;

function getDB() {
  if (typeof window === "undefined") return null;
  if (!dbPromise) {
    dbPromise = openDB<QesehOfflineDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("books")) {
          db.createObjectStore("books", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("readings")) {
          const store = db.createObjectStore("readings", { keyPath: "id" });
          store.createIndex("by-book", "bookId");
        }
      },
    });
  }
  return dbPromise;
}

/** Remove private story data from this browser after the parent signs out. */
export async function clearPrivateOfflineData(): Promise<void> {
  privateCacheDisabled = true;
  const pendingDownloads = [...automaticDownloads.values()];
  await Promise.allSettled(pendingDownloads);
  automaticDownloads.clear();

  if (dbPromise) {
    try {
      const db = await dbPromise;
      db.close();
    } catch {
      /* best-effort cleanup */
    }
    dbPromise = null;
  }

  if (typeof window === "undefined") return;

  await Promise.allSettled([
    "caches" in window ? caches.delete(MEDIA_CACHE_NAME) : Promise.resolve(false),
    "caches" in window ? caches.delete(API_CACHE_NAME) : Promise.resolve(false),
    deleteDB(DB_NAME),
  ]);

  for (let index = localStorage.length - 1; index >= 0; index -= 1) {
    const key = localStorage.key(index);
    if (key?.startsWith("qeseh-progress:")) localStorage.removeItem(key);
  }
  notifyChange();
}

/** Cache one asset and fail the whole automatic download when a required asset is unavailable. */
async function cacheAssetUrl(
  cache: Cache,
  url: string | null | undefined,
  required = true,
): Promise<number> {
  if (!url) return 0;
  try {
    const res = await fetch(url, { cache: "reload" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const clone = res.clone();
    const blob = await res.blob();
    await cache.put(url, clone);
    return blob.size;
  } catch (err) {
    console.warn("[OfflineStore] Failed to cache URL:", url, err);
    if (required) {
      throw new Error("ذخیرهٔ کامل قصه ممکن نشد.");
    }
  }
  return 0;
}

/** Validate old/existing manifests so a transient partial download is retried automatically. */
async function isBookManifestComplete(
  db: IDBPDatabase<QesehOfflineDB>,
  book: BookOfflineManifest,
): Promise<boolean> {
  if (!("caches" in window)) return false;
  const mediaCache = await caches.open(MEDIA_CACHE_NAME);
  const apiCache = await caches.open(API_CACHE_NAME);
  if (!(await apiCache.match(`/api/books/${book.id}`))) return false;

  const requiredBookAssets = [
    book.coverUrl,
    ...book.bookDetail.pages.map((page) => page.imageUrl),
  ].filter((url): url is string => Boolean(url));
  for (const url of requiredBookAssets) {
    if (!(await mediaCache.match(url))) return false;
  }

  const readings = await db.getAllFromIndex("readings", "by-book", book.id);
  for (const summary of book.bookDetail.readings) {
    const reading = readings.find((candidate) => candidate.id === summary.id);
    if (!reading) return false;
    if (!(await apiCache.match(`/api/readings/${reading.id}`))) return false;
    if (!(await mediaCache.match(reading.audioUrl))) return false;
  }
  return true;
}

/** Delete a cached URL from Cache API. */
async function uncacheAssetUrl(cache: Cache, url: string | null | undefined): Promise<void> {
  if (!url) return;
  try {
    await cache.delete(url);
  } catch {
    /* ignore */
  }
}

/** Cache API response for a GET endpoint (e.g. /api/books/123). */
async function cacheApiResponse(url: string, data: unknown): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) return;
  try {
    const cache = await caches.open(API_CACHE_NAME);
    const response = new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json" },
    });
    await cache.put(url, response);
  } catch (err) {
    console.warn("[OfflineStore] Failed to cache API response:", url, err);
  }
}

/** Download an entire book (cover + all pages + book DTO) and optionally its readings for offline use. */
export async function downloadBookOffline(
  bookId: string,
  onProgress?: (progress: number, total: number) => void,
): Promise<BookOfflineManifest | null> {
  const db = await getDB();
  if (!db || !("caches" in window)) return null;

  // 1. Fetch book details
  const res = await fetch(`/api/books/${bookId}`);
  if (!res.ok) throw new Error("دریافت اطلاعات کتاب با خطا مواجه شد.");
  const bookDetail: BookDetailDTO = await res.json();

  // 2. Cache API response for API_CACHE_NAME so /api/books/id works offline
  await cacheApiResponse(`/api/books/${bookId}`, bookDetail);

  const mediaCache = await caches.open(MEDIA_CACHE_NAME);
  let totalBytes = 0;
  let downloadedCount = 0;
  const totalAssets = (bookDetail.coverUrl ? 1 : 0) + bookDetail.pages.length + bookDetail.readings.length;

  // 3. Cache Cover
  if (bookDetail.coverUrl) {
    totalBytes += await cacheAssetUrl(mediaCache, bookDetail.coverUrl);
    downloadedCount++;
    onProgress?.(downloadedCount, totalAssets);
  }

  // 4. Cache Pages
  for (const page of bookDetail.pages) {
    totalBytes += await cacheAssetUrl(mediaCache, page.imageUrl);
    downloadedCount++;
    onProgress?.(downloadedCount, totalAssets);
  }

  // 5. Cache Readings & their assets
  for (const rSummary of bookDetail.readings) {
    const rRes = await fetch(`/api/readings/${rSummary.id}`);
    if (rRes.ok) {
      const rDetail: ReadingDetailDTO = await rRes.json();
      await cacheApiResponse(`/api/readings/${rSummary.id}`, rDetail);

      let rBytes = 0;
      rBytes += await cacheAssetUrl(mediaCache, rDetail.audioUrl);
      if (rDetail.readerPhotoUrl) {
        // A portrait is decorative; never block an otherwise complete playable story.
        rBytes += await cacheAssetUrl(mediaCache, rDetail.readerPhotoUrl, false);
      }
      totalBytes += rBytes;

      const readingManifest: ReadingOfflineManifest = {
        id: rDetail.id,
        bookId: rDetail.bookId,
        readerName: rDetail.readerName,
        readerPhotoUrl: rDetail.readerPhotoUrl,
        audioUrl: rDetail.audioUrl,
        durationSec: rDetail.durationSec,
        readingDetail: rDetail,
        downloadedAt: Date.now(),
        sizeBytes: rBytes,
      };

      await db.put("readings", readingManifest);
    } else {
      throw new Error("دریافت صدای قصه با خطا مواجه شد.");
    }
    downloadedCount++;
    onProgress?.(downloadedCount, totalAssets);
  }

  const bookManifest: BookOfflineManifest = {
    id: bookDetail.id,
    name: bookDetail.name,
    coverUrl: bookDetail.coverUrl,
    groupId: bookDetail.groupId,
    groupName: bookDetail.groupName,
    groupTheme: bookDetail.groupTheme,
    pageCount: bookDetail.pages.length,
    bookDetail,
    downloadedAt: Date.now(),
    cachedAt: Date.now(),
    sizeBytes: totalBytes,
  };

  await db.put("books", bookManifest);
  notifyChange();
  return bookManifest;
}

/**
 * Silently keep the few stories a child has opened most recently.
 * The kid never has to understand downloads, storage, or connection state.
 */
export function automaticallyCacheRecentBook(
  bookId: string,
  recentBookLimit = 3,
): Promise<BookOfflineManifest | null> {
  if (
    typeof window === "undefined" ||
    !bookId ||
    privateCacheDisabled ||
    !navigator.onLine ||
    !("caches" in window)
  ) {
    return Promise.resolve(null);
  }

  const active = automaticDownloads.get(bookId);
  if (active) return active;

  const task = (async () => {
    const db = await getDB();
    const existing = await db?.get("books", bookId);
    const cacheIsFresh =
      existing &&
      Date.now() - (existing.cachedAt ?? 0) < 6 * 60 * 60 * 1000 &&
      (await isBookManifestComplete(db!, existing));
    const manifest = cacheIsFresh
      ? { ...existing, downloadedAt: Date.now() }
      : await downloadBookOffline(bookId);
    if (db && manifest && cacheIsFresh) {
      await db.put("books", manifest);
      notifyChange();
    }
    const books = (await getAllOfflineBooks()).sort((a, b) => b.downloadedAt - a.downloadedAt);
    for (const oldBook of books.slice(Math.max(1, Math.trunc(recentBookLimit)))) {
      await removeOfflineBook(oldBook.id);
    }
    return manifest;
  })()
    .catch((err) => {
      // Automatic support should never interrupt the story experience.
      console.warn("[OfflineStore] Automatic recent-story cache skipped:", err);
      return null;
    })
    .finally(() => {
      automaticDownloads.delete(bookId);
    });

  automaticDownloads.set(bookId, task);
  return task;
}

/** Download a single reading for offline use. */
export async function downloadReadingOffline(
  readingId: string,
  onProgress?: (progress: number, total: number) => void,
): Promise<ReadingOfflineManifest | null> {
  const db = await getDB();
  if (!db || !("caches" in window)) return null;

  const res = await fetch(`/api/readings/${readingId}`);
  if (!res.ok) throw new Error("دریافت اطلاعات خوانش با خطا مواجه شد.");
  const readingDetail: ReadingDetailDTO = await res.json();

  await cacheApiResponse(`/api/readings/${readingId}`, readingDetail);

  const mediaCache = await caches.open(MEDIA_CACHE_NAME);
  let sizeBytes = 0;

  // Audio file
  sizeBytes += await cacheAssetUrl(mediaCache, readingDetail.audioUrl);
  onProgress?.(1, 2);

  // Reader photo
  if (readingDetail.readerPhotoUrl) {
    sizeBytes += await cacheAssetUrl(mediaCache, readingDetail.readerPhotoUrl);
  }
  onProgress?.(2, 2);

  const manifest: ReadingOfflineManifest = {
    id: readingDetail.id,
    bookId: readingDetail.bookId,
    readerName: readingDetail.readerName,
    readerPhotoUrl: readingDetail.readerPhotoUrl,
    audioUrl: readingDetail.audioUrl,
    durationSec: readingDetail.durationSec,
    readingDetail,
    downloadedAt: Date.now(),
    sizeBytes,
  };

  await db.put("readings", manifest);
  notifyChange();
  return manifest;
}

/** Check if a book is offline. */
export async function isBookOffline(bookId: string): Promise<boolean> {
  const db = await getDB();
  if (!db) return false;
  const book = await db.get("books", bookId);
  return !!book;
}

/** Check if a reading is offline. */
export async function isReadingOffline(readingId: string): Promise<boolean> {
  const db = await getDB();
  if (!db) return false;
  const reading = await db.get("readings", readingId);
  return !!reading;
}

/** Get manifest of an offline book. */
export async function getOfflineBook(bookId: string): Promise<BookOfflineManifest | undefined> {
  const db = await getDB();
  if (!db) return undefined;
  return db.get("books", bookId);
}

/** Get list of all offline books. */
export async function getAllOfflineBooks(): Promise<BookOfflineManifest[]> {
  const db = await getDB();
  if (!db) return [];
  return db.getAll("books");
}

/** Get list of offline readings for a book. */
export async function getOfflineReadingsForBook(bookId: string): Promise<ReadingOfflineManifest[]> {
  const db = await getDB();
  if (!db) return [];
  return db.getAllFromIndex("readings", "by-book", bookId);
}

/** Remove an offline book and all associated readings & assets from cache. */
export async function removeOfflineBook(bookId: string): Promise<void> {
  const db = await getDB();
  if (!db || !("caches" in window)) return;

  const book = await db.get("books", bookId);
  if (!book) return;

  const mediaCache = await caches.open(MEDIA_CACHE_NAME);
  const apiCache = await caches.open(API_CACHE_NAME);

  // Uncache cover and pages
  await uncacheAssetUrl(mediaCache, book.coverUrl);
  for (const page of book.bookDetail.pages) {
    await uncacheAssetUrl(mediaCache, page.imageUrl);
  }
  await uncacheAssetUrl(apiCache, `/api/books/${bookId}`);

  // Uncache readings
  const readings = await db.getAllFromIndex("readings", "by-book", bookId);
  for (const r of readings) {
    await uncacheAssetUrl(mediaCache, r.audioUrl);
    await uncacheAssetUrl(mediaCache, r.readerPhotoUrl);
    await uncacheAssetUrl(apiCache, `/api/readings/${r.id}`);
    await db.delete("readings", r.id);
  }

  await db.delete("books", bookId);
  notifyChange();
}

/** Remove an offline reading. */
export async function removeOfflineReading(readingId: string): Promise<void> {
  const db = await getDB();
  if (!db || !("caches" in window)) return;

  const reading = await db.get("readings", readingId);
  if (!reading) return;

  const mediaCache = await caches.open(MEDIA_CACHE_NAME);
  const apiCache = await caches.open(API_CACHE_NAME);

  await uncacheAssetUrl(mediaCache, reading.audioUrl);
  await uncacheAssetUrl(mediaCache, reading.readerPhotoUrl);
  await uncacheAssetUrl(apiCache, `/api/readings/${readingId}`);

  await db.delete("readings", readingId);
  notifyChange();
}

/** Get overall storage stats (used bytes + navigator storage estimate). */
export async function getStorageStats(): Promise<{
  usedBytes: number;
  quotaBytes: number;
  offlineBooksCount: number;
}> {
  let usedBytes = 0;
  let offlineBooksCount = 0;

  const books = await getAllOfflineBooks();
  offlineBooksCount = books.length;
  for (const b of books) {
    usedBytes += b.sizeBytes || 0;
  }

  let quotaBytes = 500 * 1024 * 1024; // fallback 500 MB
  if (typeof navigator !== "undefined" && navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (est.quota) quotaBytes = est.quota;
      // Note: est.usage includes all site storage (precache, API cache, etc.)
      // We intentionally use only the IDB-tracked sizeBytes for accuracy.
    } catch {
      /* ignore */
    }
  }

  return { usedBytes, quotaBytes, offlineBooksCount };
}
