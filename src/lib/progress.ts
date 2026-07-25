export type NormalizedPlaybackProgress = {
  positionSec: number;
  pageIndex: number;
  completed: boolean;
};

export type LocalPlaybackProgress = NormalizedPlaybackProgress & {
  readingId: string;
  updatedAt: number;
  /** Server checkpoint this offline change was based on; avoids comparing device clocks. */
  baseServerUpdatedAt?: string | null;
};

const LOCAL_PROGRESS_PREFIX = "qeseh-progress:";

/** Device fallback for checkpoints made while the family is offline. */
export function writeLocalPlaybackProgress(
  input: Omit<LocalPlaybackProgress, "updatedAt">,
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      `${LOCAL_PROGRESS_PREFIX}${input.readingId}`,
      JSON.stringify({ ...input, updatedAt: Date.now() }),
    );
  } catch {
    // Storage can be unavailable in private mode; server checkpoints still work.
  }
}

export function readLocalPlaybackProgress(readingId: string): LocalPlaybackProgress | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(`${LOCAL_PROGRESS_PREFIX}${readingId}`);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<LocalPlaybackProgress>;
    if (
      value.readingId !== readingId ||
      !Number.isFinite(value.positionSec) ||
      !Number.isInteger(value.pageIndex) ||
      typeof value.completed !== "boolean" ||
      !Number.isFinite(value.updatedAt) ||
      !(
        value.baseServerUpdatedAt === undefined ||
        value.baseServerUpdatedAt === null ||
        typeof value.baseServerUpdatedAt === "string"
      )
    ) {
      return null;
    }
    return value as LocalPlaybackProgress;
  } catch {
    return null;
  }
}

/**
 * Mark a successful server save without deleting a newer local checkpoint that
 * may have been written while the request was in flight.
 */
export function acknowledgeLocalPlaybackProgress(
  readingId: string,
  saved: NormalizedPlaybackProgress,
  serverUpdatedAt: string,
): void {
  const current = readLocalPlaybackProgress(readingId);
  if (!current || typeof window === "undefined") return;

  if (
    current.positionSec === saved.positionSec &&
    current.pageIndex === saved.pageIndex &&
    current.completed === saved.completed
  ) {
    localStorage.removeItem(`${LOCAL_PROGRESS_PREFIX}${readingId}`);
    return;
  }

  try {
    localStorage.setItem(
      `${LOCAL_PROGRESS_PREFIX}${readingId}`,
      JSON.stringify({ ...current, baseServerUpdatedAt: serverUpdatedAt }),
    );
  } catch {
    /* best effort; the newer in-memory/server checkpoint path still works */
  }
}

export function clearLocalPlaybackProgress(readingId: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(`${LOCAL_PROGRESS_PREFIX}${readingId}`);
  } catch {
    /* ignore unavailable browser storage */
  }
}

/**
 * Keep browser-reported playback state within the actual story bounds.
 * This helper stays framework-free so the edge cases are easy to unit test.
 */
export function normalizePlaybackProgress(
  input: { positionSec: number; pageIndex: number; completed?: boolean },
  durationSec: number,
  pageCount: number,
): NormalizedPlaybackProgress {
  const safeDuration = Number.isFinite(durationSec) ? Math.max(0, durationSec) : 0;
  const safePosition = Number.isFinite(input.positionSec) ? Math.max(0, input.positionSec) : 0;
  const positionSec = safeDuration > 0 ? Math.min(safePosition, safeDuration) : safePosition;
  const maxPageIndex = Math.max(0, Math.trunc(pageCount) - 1);
  const pageIndex = Math.min(Math.max(0, Math.trunc(input.pageIndex)), maxPageIndex);

  return {
    positionSec,
    pageIndex,
    completed: Boolean(input.completed),
  };
}
