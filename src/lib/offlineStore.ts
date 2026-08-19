import { deleteDB, openDB, DBSchema, IDBPDatabase } from "idb";
import type { BookDetailDTO, ReadingDetailDTO } from "./types";
import {
  bookMediaUrls,
  isReadingDetailPlayableForBook,
  playableReadingSummaries,
  readingMediaUrls,
  requiredBookImageUrls,
  unreferencedMediaUrls,
} from "./offline-policy";

const DB_NAME = "qeseh-offline";
const DB_VERSION = 3;
export const MEDIA_CACHE_NAME = "offline-media-v3";
export const API_CACHE_NAME = "api-data-v3";
const LEGACY_CACHE_NAMES = [
  "offline-media-v1",
  "api-data-v1",
  "offline-media-v2",
  "api-data-v2",
  "api-runtime-v2",
] as const;
const RUNTIME_API_CACHE_NAME = "api-runtime-v3";

/** Notify UI hooks that offline store data changed. */
function notifyChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("offlineStoreChanged"));
  }
}

export interface BookOfflineManifest {
  /** Missing on v1 manifests, which are deliberately invalidated during the V2 upgrade. */
  schemaVersion?: 2;
  id: string;
  name: string;
  coverUrl: string | null;
  groupId: string;
  groupName: string;
  groupTheme: string;
  pageCount: number;
  contentRevision?: number;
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
const privateOperations = new Set<Promise<unknown>>();
const bookOperationTails = new Map<string, Promise<void>>();
let privateCacheDisabled = false;

function getDB() {
  if (typeof window === "undefined") return null;
  if (!dbPromise) {
    dbPromise = openDB<QesehOfflineDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion, _newVersion, transaction) {
        if (!db.objectStoreNames.contains("books")) {
          db.createObjectStore("books", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("readings")) {
          const store = db.createObjectStore("readings", { keyPath: "id" });
          store.createIndex("by-book", "bookId");
        }
        // Pre-tenancy manifests and caches have no workspace identity. They must never survive an
        // account upgrade or tenant switch, even if the globally unique content ids happen to
        // match a resource visible in another workspace.
        if (oldVersion > 0 && oldVersion < 3) {
          transaction.objectStore("books").clear();
          transaction.objectStore("readings").clear();
        }
      },
      blocking() {
        // Let another tab's logout/version upgrade delete the private database immediately.
        void dbPromise?.then((db) => db.close()).catch(() => undefined);
        dbPromise = null;
      },
      terminated() {
        dbPromise = null;
      },
    });
  }
  return dbPromise;
}

/** Remove private story data from this browser after the parent signs out. */
export async function clearPrivateOfflineData(): Promise<void> {
  privateCacheDisabled = true;
  const pendingDownloads = [
    ...new Set([...privateOperations, ...automaticDownloads.values()]),
  ];
  await Promise.allSettled(pendingDownloads);
  automaticDownloads.clear();
  bookOperationTails.clear();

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

  const stageCaches =
    "caches" in window
      ? (await caches.keys()).filter((name) => name.startsWith("offline-stage-"))
      : [];

  await Promise.allSettled([
    "caches" in window ? caches.delete(MEDIA_CACHE_NAME) : Promise.resolve(false),
    "caches" in window ? caches.delete(API_CACHE_NAME) : Promise.resolve(false),
    "caches" in window ? caches.delete(RUNTIME_API_CACHE_NAME) : Promise.resolve(false),
    ...("caches" in window
      ? LEGACY_CACHE_NAMES.map((cacheName) => caches.delete(cacheName))
      : []),
    ...stageCaches.map((cacheName) => caches.delete(cacheName)),
    deleteDB(DB_NAME),
  ]);

  for (let index = localStorage.length - 1; index >= 0; index -= 1) {
    const key = localStorage.key(index);
    if (key?.startsWith("qeseh-progress:")) localStorage.removeItem(key);
  }
  sessionStorage.removeItem("storybook-admin-impersonation-warning-v1");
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
  if (!("caches" in window) || book.schemaVersion !== 2) return false;
  const mediaCache = await caches.open(MEDIA_CACHE_NAME);
  const apiCache = await caches.open(API_CACHE_NAME);
  const cachedBookResponse = await apiCache.match(`/api/books/${book.id}`);
  if (!cachedBookResponse) return false;
  try {
    const cachedBook = (await cachedBookResponse.json()) as BookDetailDTO;
    if (
      cachedBook.id !== book.id ||
      cachedBook.schemaVersion !== 2 ||
      cachedBook.contentRevision !== book.contentRevision ||
      book.bookDetail.id !== book.id ||
      book.bookDetail.schemaVersion !== 2 ||
      book.bookDetail.contentRevision !== book.contentRevision ||
      cachedBook.layoutRevision !== book.bookDetail.layoutRevision ||
      cachedBook.publicationStatus !== "PUBLISHED"
    ) {
      return false;
    }
  } catch {
    return false;
  }
  for (const url of requiredBookImageUrls(book.bookDetail)) {
    if (!(await mediaCache.match(url))) return false;
  }

  const playable = playableReadingSummaries(book.bookDetail);
  if (book.bookDetail.publicationStatus !== "PUBLISHED" || playable.length === 0) return false;
  const readings = await db.getAllFromIndex("readings", "by-book", book.id);
  for (const summary of playable) {
    const reading = readings.find((candidate) => candidate.id === summary.id);
    if (!reading || !isReadingDetailPlayableForBook(book.bookDetail, reading.readingDetail)) {
      return false;
    }
    const cachedReadingResponse = await apiCache.match(`/api/readings/${reading.id}`);
    if (!cachedReadingResponse) return false;
    try {
      const cachedReading = (await cachedReadingResponse.json()) as ReadingDetailDTO;
      if (
        cachedReading.id !== reading.id ||
        cachedReading.audioUrl !== reading.audioUrl ||
        !isReadingDetailPlayableForBook(book.bookDetail, cachedReading)
      ) {
        return false;
      }
    } catch {
      return false;
    }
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

async function putJson(cache: Cache, url: string, data: unknown) {
  await cache.put(
    url,
    new Response(JSON.stringify(data), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    }),
  );
}

function trackPrivateOperation<T>(operation: Promise<T>): Promise<T> {
  privateOperations.add(operation);
  void operation.then(
    () => privateOperations.delete(operation),
    () => privateOperations.delete(operation),
  );
  return operation;
}

/** Serialize publication/removal for one book so an older in-flight revision cannot win a race. */
function runExclusiveBookOperation<T>(bookId: string, operation: () => Promise<T>): Promise<T> {
  const previous = bookOperationTails.get(bookId) ?? Promise.resolve();
  const result = previous.catch(() => undefined).then(operation);
  const tail = result.then(
    () => undefined,
    () => undefined,
  );
  bookOperationTails.set(bookId, tail);
  void tail.then(() => {
    if (bookOperationTails.get(bookId) === tail) bookOperationTails.delete(bookId);
  });
  return result;
}

async function cleanupStaleStageCaches(): Promise<void> {
  const now = Date.now();
  const names = await caches.keys();
  await Promise.all(
    names
      .filter((name) => {
        if (!name.startsWith("offline-stage-")) return false;
        const timestamp = Number(name.split("-").at(-1));
        return !Number.isFinite(timestamp) || now - timestamp > 60 * 60 * 1000;
      })
      .map((name) => caches.delete(name)),
  );
}

async function storedMediaReferences(db: IDBPDatabase<QesehOfflineDB>): Promise<Set<string>> {
  const [books, readings] = await Promise.all([db.getAll("books"), db.getAll("readings")]);
  return new Set([
    ...books.flatMap((book) => bookMediaUrls(book.bookDetail)),
    ...readings.flatMap(readingMediaUrls),
  ]);
}

async function cleanupUnreferencedMedia(
  db: IDBPDatabase<QesehOfflineDB>,
  cache: Cache,
  candidates: Iterable<string>,
): Promise<void> {
  const referenced = await storedMediaReferences(db);
  await Promise.all(
    unreferencedMediaUrls(candidates, referenced).map((url) => uncacheAssetUrl(cache, url)),
  );
}

/**
 * Download a complete revision into an isolated cache, then publish media, API snapshots and IDB
 * manifests in that order. A failed download therefore leaves the last complete revision usable.
 */
export function downloadBookOffline(
  bookId: string,
  onProgress?: (progress: number, total: number) => void,
  prefetchedBook?: BookDetailDTO,
): Promise<BookOfflineManifest | null> {
  if (typeof window === "undefined" || privateCacheDisabled || !("caches" in window)) {
    return Promise.resolve(null);
  }
  return trackPrivateOperation(
    runExclusiveBookOperation(bookId, () =>
      downloadBookOfflineInternal(bookId, onProgress, prefetchedBook),
    ),
  );
}

async function downloadBookOfflineInternal(
  bookId: string,
  onProgress?: (progress: number, total: number) => void,
  prefetchedBook?: BookDetailDTO,
): Promise<BookOfflineManifest | null> {
  if (privateCacheDisabled) return null;
  const db = await getDB();
  if (!db || !("caches" in window)) return null;
  await cleanupStaleStageCaches().catch(() => undefined);

  let bookDetail = prefetchedBook;
  if (!bookDetail) {
    const response = await fetch(`/api/books/${bookId}`, { cache: "no-store" });
    if (!response.ok) throw new Error("دریافت اطلاعات کتاب با خطا مواجه شد.");
    bookDetail = (await response.json()) as BookDetailDTO;
  }
  if (
    bookDetail.id !== bookId ||
    bookDetail.schemaVersion !== 2 ||
    bookDetail.publicationStatus !== "PUBLISHED"
  ) {
    throw new Error("این کتاب هنوز برای استفادهٔ آفلاین آماده نیست.");
  }

  const readyReadings = playableReadingSummaries(bookDetail);
  const requiredBookAssets = requiredBookImageUrls(bookDetail);
  if (requiredBookAssets.length === 0 || readyReadings.length === 0) {
    throw new Error("این کتاب هنوز یک نسخهٔ کامل و قابل پخش ندارد.");
  }
  const totalAssets =
    requiredBookAssets.length + (bookDetail.coverUrl ? 1 : 0) + readyReadings.length;
  const stageName = `offline-stage-${bookId}-${bookDetail.contentRevision}-${Date.now()}`;
  const stageCache = await caches.open(stageName);
  const readingManifests: ReadingOfflineManifest[] = [];
  let totalBytes = 0;
  let downloadedCount = 0;

  try {
    await putJson(stageCache, `/api/books/${bookId}`, bookDetail);
    for (const url of requiredBookAssets) {
      totalBytes += await cacheAssetUrl(stageCache, url);
      downloadedCount += 1;
      onProgress?.(downloadedCount, totalAssets);
    }
    if (bookDetail.coverUrl) {
      totalBytes += await cacheAssetUrl(stageCache, bookDetail.coverUrl, false);
      downloadedCount += 1;
      onProgress?.(downloadedCount, totalAssets);
    }

    for (const summary of readyReadings) {
      const response = await fetch(`/api/readings/${summary.id}`, { cache: "no-store" });
      if (!response.ok) throw new Error("دریافت صدای قصه با خطا مواجه شد.");
      const detail = (await response.json()) as ReadingDetailDTO;
      if (!isReadingDetailPlayableForBook(bookDetail, detail)) {
        throw new Error("زمان‌بندی این خوانش هنوز برای نسخهٔ فعلی کتاب آماده نیست.");
      }
      await putJson(stageCache, `/api/readings/${detail.id}`, detail);
      let readingBytes = await cacheAssetUrl(stageCache, detail.audioUrl);
      if (detail.readerPhotoUrl) {
        // A portrait is decorative; never block an otherwise complete playable story.
        readingBytes += await cacheAssetUrl(stageCache, detail.readerPhotoUrl, false);
      }
      totalBytes += readingBytes;
      readingManifests.push({
        id: detail.id,
        bookId: detail.bookId,
        readerName: detail.readerName,
        readerPhotoUrl: detail.readerPhotoUrl,
        audioUrl: detail.audioUrl,
        durationSec: detail.durationSec,
        readingDetail: detail,
        downloadedAt: Date.now(),
        sizeBytes: readingBytes,
      });
      downloadedCount += 1;
      onProgress?.(downloadedCount, totalAssets);
    }

    // The book can change while its media is downloading. Never publish a mixed revision.
    const confirmationResponse = await fetch(`/api/books/${bookId}`, { cache: "no-store" });
    if (!confirmationResponse.ok) throw new Error("تأیید نسخهٔ کتاب انجام نشد.");
    const confirmed = (await confirmationResponse.json()) as BookDetailDTO;
    if (
      confirmed.contentRevision !== bookDetail.contentRevision ||
      confirmed.publicationStatus !== "PUBLISHED"
    ) {
      throw new Error("کتاب هنگام دانلود تغییر کرد؛ دانلود دوباره انجام می‌شود.");
    }

    const mediaCache = await caches.open(MEDIA_CACHE_NAME);
    const apiCache = await caches.open(API_CACHE_NAME);
    const mediaUrls = [
      ...bookMediaUrls(bookDetail),
      ...readingManifests.flatMap(readingMediaUrls),
    ];
    const apiUrls = [
      `/api/books/${bookId}`,
      ...readingManifests.map((reading) => `/api/readings/${reading.id}`),
    ];

    const manifest: BookOfflineManifest = {
      schemaVersion: 2,
      id: bookDetail.id,
      name: bookDetail.name,
      coverUrl: bookDetail.coverUrl,
      groupId: bookDetail.groupId,
      groupName: bookDetail.groupName,
      groupTheme: bookDetail.groupTheme,
      pageCount: bookDetail.pages.length,
      contentRevision: bookDetail.contentRevision,
      bookDetail,
      downloadedAt: Date.now(),
      cachedAt: Date.now(),
      sizeBytes: totalBytes,
    };

    const previousBook = await db.get("books", bookId);
    const previousReadings = await db.getAllFromIndex("readings", "by-book", bookId);
    const nextReadingIds = new Set(readingManifests.map((reading) => reading.id));
    const priorApi = new Map<string, Response | null>();
    const priorMedia = new Map<string, Response | null>();
    for (const url of apiUrls) priorApi.set(url, (await apiCache.match(url)) ?? null);
    for (const url of new Set(mediaUrls)) {
      priorMedia.set(url, (await mediaCache.match(url)) ?? null);
    }

    let manifestCommitted = false;
    try {
      for (const url of new Set(mediaUrls)) {
        const staged = await stageCache.match(url);
        if (staged) await mediaCache.put(url, staged);
      }
      for (const url of apiUrls) {
        const staged = await stageCache.match(url);
        if (!staged) throw new Error("بستهٔ آفلاین کامل نشد.");
        await apiCache.put(url, staged);
      }
      if (privateCacheDisabled) throw new Error("ذخیرهٔ آفلاین متوقف شد.");

      const transaction = db.transaction(["books", "readings"], "readwrite");
      for (const reading of previousReadings) {
        if (!nextReadingIds.has(reading.id)) {
          await transaction.objectStore("readings").delete(reading.id);
        }
      }
      for (const reading of readingManifests) {
        await transaction.objectStore("readings").put(reading);
      }
      await transaction.objectStore("books").put(manifest);
      await transaction.done;
      manifestCommitted = true;
    } catch (error) {
      if (!manifestCommitted) {
        await Promise.allSettled(
          apiUrls.map(async (url) => {
            const previous = priorApi.get(url);
            if (previous) await apiCache.put(url, previous);
            else await apiCache.delete(url);
          }),
        );
        await Promise.allSettled(
          [...new Set(mediaUrls)].map(async (url) => {
            const previous = priorMedia.get(url);
            if (previous) await mediaCache.put(url, previous);
            else await mediaCache.delete(url);
          }),
        );
      }
      throw error;
    }

    for (const reading of previousReadings) {
      if (!nextReadingIds.has(reading.id)) {
        await uncacheAssetUrl(apiCache, `/api/readings/${reading.id}`);
      }
    }
    const obsoleteMedia = [
      ...(previousBook ? bookMediaUrls(previousBook.bookDetail) : []),
      ...previousReadings.flatMap(readingMediaUrls),
    ];
    await cleanupUnreferencedMedia(db, mediaCache, obsoleteMedia).catch((error) => {
      console.warn("[OfflineStore] Deferred obsolete-media cleanup:", error);
    });
    notifyChange();
    return manifest;
  } finally {
    await caches.delete(stageName).catch(() => false);
  }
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
    const response = await fetch(`/api/books/${bookId}`, { cache: "no-store" });
    if (!response.ok) {
      if (response.status === 404 || response.status === 410) await removeOfflineBook(bookId);
      throw new Error("بررسی نسخهٔ تازهٔ کتاب انجام نشد.");
    }
    const current = (await response.json()) as BookDetailDTO;
    if (
      current.schemaVersion !== 2 ||
      current.publicationStatus !== "PUBLISHED" ||
      playableReadingSummaries(current).length === 0
    ) {
      if (existing) await removeOfflineBook(bookId);
      return null;
    }
    const currentIsComplete =
      existing?.schemaVersion === 2 &&
      existing.contentRevision === current.contentRevision &&
      (await isBookManifestComplete(db!, existing));
    const manifest = currentIsComplete
      ? { ...existing, downloadedAt: Date.now(), cachedAt: Date.now() }
      : await downloadBookOffline(bookId, undefined, current);
    if (db && manifest && currentIsComplete) {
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

/** A reading is only useful with its exact pages, so this publishes the whole coherent pack. */
export function downloadReadingOffline(
  readingId: string,
  onProgress?: (progress: number, total: number) => void,
): Promise<ReadingOfflineManifest | null> {
  if (typeof window === "undefined" || privateCacheDisabled || !("caches" in window)) {
    return Promise.resolve(null);
  }
  return trackPrivateOperation(downloadReadingOfflineInternal(readingId, onProgress));
}

async function downloadReadingOfflineInternal(
  readingId: string,
  onProgress?: (progress: number, total: number) => void,
): Promise<ReadingOfflineManifest | null> {
  const db = await getDB();
  if (!db || !("caches" in window)) return null;

  const res = await fetch(`/api/readings/${readingId}`, { cache: "no-store" });
  if (!res.ok) throw new Error("دریافت اطلاعات خوانش با خطا مواجه شد.");
  const readingDetail: ReadingDetailDTO = await res.json();
  const bookResponse = await fetch(`/api/books/${readingDetail.bookId}`, { cache: "no-store" });
  if (!bookResponse.ok) throw new Error("دریافت صفحه‌های کتاب با خطا مواجه شد.");
  const book = (await bookResponse.json()) as BookDetailDTO;
  if (!isReadingDetailPlayableForBook(book, readingDetail)) {
    throw new Error("این خوانش هنوز برای استفادهٔ آفلاین آماده نیست.");
  }
  await runExclusiveBookOperation(book.id, () =>
    downloadBookOfflineInternal(book.id, onProgress, book),
  );
  return (await db.get("readings", readingId)) ?? null;
}

/** Check if a book is offline. */
export async function isBookOffline(bookId: string): Promise<boolean> {
  const db = await getDB();
  if (!db || !("caches" in window)) return false;
  const book = await db.get("books", bookId);
  return book ? isBookManifestComplete(db, book) : false;
}

/** Check if a reading is offline. */
export async function isReadingOffline(readingId: string): Promise<boolean> {
  const db = await getDB();
  if (!db || !("caches" in window)) return false;
  const reading = await db.get("readings", readingId);
  if (!reading || reading.readingDetail.timingStatus !== "READY") return false;
  const book = await db.get("books", reading.bookId);
  if (book) return isBookManifestComplete(db, book);
  const mediaCache = await caches.open(MEDIA_CACHE_NAME);
  const apiCache = await caches.open(API_CACHE_NAME);
  return Boolean(
    (await apiCache.match(`/api/readings/${readingId}`)) &&
      (await mediaCache.match(reading.audioUrl)),
  );
}

/** Get manifest of an offline book. */
export async function getOfflineBook(bookId: string): Promise<BookOfflineManifest | undefined> {
  const db = await getDB();
  if (!db) return undefined;
  const book = await db.get("books", bookId);
  return book?.schemaVersion === 2 ? book : undefined;
}

/** Get list of all offline books. */
export async function getAllOfflineBooks(): Promise<BookOfflineManifest[]> {
  const db = await getDB();
  if (!db) return [];
  return (await db.getAll("books")).filter((book) => book.schemaVersion === 2);
}

/** Get list of offline readings for a book. */
export async function getOfflineReadingsForBook(bookId: string): Promise<ReadingOfflineManifest[]> {
  const db = await getDB();
  if (!db) return [];
  return db.getAllFromIndex("readings", "by-book", bookId);
}

/** Remove an offline book and all associated readings & assets from cache. */
export function removeOfflineBook(bookId: string): Promise<void> {
  if (typeof window === "undefined" || !("caches" in window)) return Promise.resolve();
  return trackPrivateOperation(
    runExclusiveBookOperation(bookId, () => removeOfflineBookInternal(bookId)),
  );
}

async function removeOfflineBookInternal(bookId: string): Promise<void> {
  const db = await getDB();
  if (!db || !("caches" in window)) return;

  const book = await db.get("books", bookId);
  if (!book) return;

  const readings = await db.getAllFromIndex("readings", "by-book", bookId);
  const candidates = [
    ...bookMediaUrls(book.bookDetail),
    ...readings.flatMap(readingMediaUrls),
  ];
  const transaction = db.transaction(["books", "readings"], "readwrite");
  for (const reading of readings) {
    await transaction.objectStore("readings").delete(reading.id);
  }
  await transaction.objectStore("books").delete(bookId);
  await transaction.done;

  const mediaCache = await caches.open(MEDIA_CACHE_NAME);
  const apiCache = await caches.open(API_CACHE_NAME);
  await Promise.all([
    uncacheAssetUrl(apiCache, `/api/books/${bookId}`),
    ...readings.map((reading) =>
      uncacheAssetUrl(apiCache, `/api/readings/${reading.id}`),
    ),
  ]);
  await cleanupUnreferencedMedia(db, mediaCache, candidates);
  notifyChange();
}

/** Remove an offline reading. */
export async function removeOfflineReading(readingId: string): Promise<void> {
  const db = await getDB();
  if (!db || !("caches" in window)) return;

  const reading = await db.get("readings", readingId);
  if (!reading) return;
  if (await db.get("books", reading.bookId)) {
    await removeOfflineBook(reading.bookId);
    return;
  }

  const mediaCache = await caches.open(MEDIA_CACHE_NAME);
  const apiCache = await caches.open(API_CACHE_NAME);

  await db.delete("readings", readingId);
  await uncacheAssetUrl(apiCache, `/api/readings/${readingId}`);
  await cleanupUnreferencedMedia(db, mediaCache, readingMediaUrls(reading));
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
