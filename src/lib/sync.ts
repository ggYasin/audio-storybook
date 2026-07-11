import type { SyncPointDTO } from "./types";

/**
 * Shift sync points to a new trimmed timeline (requirements.md §4.2): trimming the start by
 * `startOffset` seconds moves every point back by that offset. Points that fall before the new
 * start are clamped to 0; points beyond the new end are dropped. Page 0 is always anchored at 0.
 */
export function shiftSyncPoints(
  points: SyncPointDTO[],
  startOffset: number,
  newDuration: number,
  pageCount: number,
): SyncPointDTO[] {
  const shifted = points
    .filter((sp) => sp.pageIndex < pageCount)
    .map((sp) => ({
      pageIndex: sp.pageIndex,
      timeSec: Math.max(0, Number((sp.timeSec - startOffset).toFixed(2))),
    }))
    // Drop points that now fall past the end of the trimmed audio (except page 0).
    .filter((sp) => sp.pageIndex === 0 || sp.timeSec <= newDuration + 0.01);

  // Guarantee page 0 starts at 0.
  const hasPageZero = shifted.some((sp) => sp.pageIndex === 0);
  if (!hasPageZero) shifted.push({ pageIndex: 0, timeSec: 0 });

  return shifted.sort((a, b) => a.pageIndex - b.pageIndex);
}
