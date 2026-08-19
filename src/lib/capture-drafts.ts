import { openDB, type DBSchema } from "idb";
import type {
  CapturePageMode,
  CaptureRecipe,
  CaptureWarning,
} from "./capture-studio";

export type PersistedCaptureItem = {
  id: string;
  name: string;
  sourceBlob: Blob;
  renderedBlob?: Blob;
  recipe: CaptureRecipe;
  warnings: CaptureWarning[];
  fingerprint?: string;
  state: "processing" | "ready" | "error";
  error?: string;
  createdAt: number;
};

export type CaptureDraft = {
  key: string;
  bookId: string;
  pageMode: CapturePageMode;
  items: PersistedCaptureItem[];
  updatedAt: number;
};

interface CaptureDraftDatabase extends DBSchema {
  drafts: {
    key: string;
    value: CaptureDraft;
    indexes: { "by-updated-at": number };
  };
}

const DB_NAME = "storybook-page-capture-v1";

export const captureDraftKey = (bookId: string, pageMode: CapturePageMode) =>
  `${bookId}:${pageMode}`;

const database = () => {
  if (typeof indexedDB === "undefined") return null;
  return openDB<CaptureDraftDatabase>(DB_NAME, 1, {
    upgrade(db) {
      const store = db.createObjectStore("drafts", { keyPath: "key" });
      store.createIndex("by-updated-at", "updatedAt");
    },
  });
};

export async function loadCaptureDraft(
  bookId: string,
  pageMode: CapturePageMode,
): Promise<CaptureDraft | null> {
  const db = database();
  if (!db) return null;
  return (await (await db).get("drafts", captureDraftKey(bookId, pageMode))) ?? null;
}

export async function saveCaptureDraft(
  bookId: string,
  pageMode: CapturePageMode,
  items: PersistedCaptureItem[],
): Promise<void> {
  const db = database();
  if (!db) return;
  const key = captureDraftKey(bookId, pageMode);
  if (items.length === 0) {
    await (await db).delete("drafts", key);
    return;
  }
  await (await db).put("drafts", {
    key,
    bookId,
    pageMode,
    items,
    updatedAt: Date.now(),
  });
}

export async function clearCaptureDraft(
  bookId: string,
  pageMode: CapturePageMode,
): Promise<void> {
  const db = database();
  if (!db) return;
  await (await db).delete("drafts", captureDraftKey(bookId, pageMode));
}
