import type { SpreadCueDTO, SyncPointDTO } from "./types";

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

/** Shift spread cues after trimming while preserving stable spread identity. */
export function shiftSpreadCues(
  cues: SpreadCueDTO[],
  startOffset: number,
  newDuration: number,
  spreadIds: string[],
): SpreadCueDTO[] {
  if (spreadIds.length === 0) return [];
  const valid = new Set(spreadIds);
  const indexById = new Map(spreadIds.map((id, index) => [id, index]));
  const shifted = cues
    .filter((cue) => valid.has(cue.spreadId))
    .map((cue) => ({
      spreadId: cue.spreadId,
      spreadIndex: indexById.get(cue.spreadId) ?? cue.spreadIndex,
      timeSec: Math.max(0, Number((cue.timeSec - startOffset).toFixed(2))),
    }))
    .filter((cue) => cue.spreadIndex === 0 || cue.timeSec <= newDuration + 0.01);

  const firstId = spreadIds[0];
  const first = shifted.find((cue) => cue.spreadId === firstId);
  if (first) first.timeSec = 0;
  else shifted.push({ spreadId: firstId, spreadIndex: 0, timeSec: 0 });

  return shifted.sort((firstCue, secondCue) => firstCue.spreadIndex - secondCue.spreadIndex);
}
