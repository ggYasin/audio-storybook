import type { ChildSpread } from "./childBook";
import type { CueSuggestionDTO, SpreadCueDTO } from "./types";

export type InitializedSpreadCues = {
  cues: SpreadCueDTO[];
  /** Suggested values are useful starting points, never publishable until a parent reviews them. */
  suggestedSpreadIds: string[];
};

/**
 * Rehomes orphaned cues after a layout edit without overwriting cues still attached by stable id.
 * Suggestions are processed in former spread order; equal-distance ties prefer the next spread.
 */
export function initializeSpreadCues(
  spreads: ChildSpread[],
  attachedCues: SpreadCueDTO[],
  suggestions: CueSuggestionDTO[],
): InitializedSpreadCues {
  const spreadById = new Map(spreads.map((spread, index) => [spread.id, { spread, index }]));
  const assigned = new Map<string, SpreadCueDTO>();

  for (const cue of attachedCues) {
    const current = spreadById.get(cue.spreadId);
    if (!current || assigned.has(cue.spreadId) || !Number.isFinite(cue.timeSec)) continue;
    assigned.set(cue.spreadId, {
      spreadId: cue.spreadId,
      spreadIndex: current.index,
      timeSec: Math.max(0, cue.timeSec),
    });
  }

  const suggestedSpreadIds: string[] = [];
  const orderedSuggestions = suggestions
    .filter(
      (suggestion) =>
        Number.isInteger(suggestion.previousSpreadIndex) && Number.isFinite(suggestion.timeSec),
    )
    .slice()
    .sort(
      (first, second) =>
        first.previousSpreadIndex - second.previousSpreadIndex || first.timeSec - second.timeSec,
    );

  for (const suggestion of orderedSuggestions) {
    const target = spreads
      .map((spread, index) => ({ spread, index }))
      .filter(({ spread }) => !assigned.has(spread.id))
      .sort((first, second) => {
        const firstDistance = Math.abs(first.index - suggestion.previousSpreadIndex);
        const secondDistance = Math.abs(second.index - suggestion.previousSpreadIndex);
        if (firstDistance !== secondDistance) return firstDistance - secondDistance;
        const firstBehind = first.index < suggestion.previousSpreadIndex ? 1 : 0;
        const secondBehind = second.index < suggestion.previousSpreadIndex ? 1 : 0;
        return firstBehind - secondBehind || first.index - second.index;
      })[0];
    if (!target) break;
    assigned.set(target.spread.id, {
      spreadId: target.spread.id,
      spreadIndex: target.index,
      timeSec: Math.max(0, suggestion.timeSec),
    });
    suggestedSpreadIds.push(target.spread.id);
  }

  return {
    cues: [...assigned.values()].sort((first, second) => first.spreadIndex - second.spreadIndex),
    suggestedSpreadIds,
  };
}
