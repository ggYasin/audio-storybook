import type {
  BookDetailDTO,
  BookPageMode,
  PageItemDTO,
  ReadingDetailDTO,
  SpreadCueDTO,
} from "./types";

export type ChildLeafCrop = "FULL_PAGE" | "LEFT_HALF" | "RIGHT_HALF";

export type ChildLeaf = {
  id: string;
  kind: "IMAGE" | "BLANK";
  imageUrl: string | null;
  thumbnailUrl: string | null;
  crop: ChildLeafCrop;
  label: string;
  explicitBlank: boolean;
};

export type ChildSpread = {
  id: string;
  index: number;
  right: ChildLeaf;
  left: ChildLeaf;
  source: BookPageMode;
};

export type ChildSpreadCue = SpreadCueDTO;

type LegacyBookLike = Pick<BookDetailDTO, "pages"> &
  Partial<Pick<BookDetailDTO, "pageMode" | "spreads">>;

const blankLeaf = (id: string, label: string, explicitBlank = false): ChildLeaf => ({
  id,
  kind: "BLANK",
  imageUrl: null,
  thumbnailUrl: null,
  crop: "FULL_PAGE",
  label,
  explicitBlank,
});

function itemLeaf(
  item: PageItemDTO | null | undefined,
  crop: ChildLeafCrop,
  fallbackId: string,
  label: string,
): ChildLeaf {
  if (!item || item.kind === "BLANK" || !item.imageUrl) {
    return blankLeaf(item?.id ?? fallbackId, label, item?.blankRole === "ALIGNMENT");
  }
  return {
    id: item.id,
    kind: "IMAGE",
    imageUrl: item.imageUrl,
    thumbnailUrl: item.thumbnailUrl,
    crop,
    label,
    explicitBlank: false,
  };
}

/**
 * The only child-side book compiler. Parent preview/recording tools should consume this same
 * representation so pairing, blank pages, and wide-image clipping can never drift from playback.
 */
export function compileChildSpreads(book: LegacyBookLike): ChildSpread[] {
  const pageMode = book.pageMode ?? "SINGLE_PAGE";
  if (book.spreads) {
    return book.spreads
      .slice()
      .sort((a, b) => a.index - b.index)
      .map((spread, index) => {
        const display = index + 1;
        if (pageMode === "DOUBLE_SPREAD") {
          const full = spread.full;
          return {
            id: spread.id,
            index,
            source: pageMode,
            right: itemLeaf(
              full,
              "RIGHT_HALF",
              `${spread.id}:right`,
              `نیمهٔ راستِ بازهٔ ${display}`,
            ),
            left: itemLeaf(
              full,
              "LEFT_HALF",
              `${spread.id}:left`,
              `نیمهٔ چپِ بازهٔ ${display}`,
            ),
          };
        }
        return {
          id: spread.id,
          index,
          source: pageMode,
          right: itemLeaf(
            spread.right,
            "FULL_PAGE",
            `${spread.id}:right`,
            `صفحهٔ راستِ بازهٔ ${display}`,
          ),
          left: itemLeaf(
            spread.left,
            "FULL_PAGE",
            `${spread.id}:left`,
            `صفحهٔ چپِ بازهٔ ${display}`,
          ),
        };
      });
  }

  // Compatibility with pre-V2 responses during the expand/backfill deployment window.
  const pages = (book.pages ?? []).slice().sort((a, b) => a.index - b.index);
  const result: ChildSpread[] = [];
  for (let index = 0; index < pages.length; index += 2) {
    const spreadIndex = Math.floor(index / 2);
    const right = pages[index];
    const left = pages[index + 1];
    result.push({
      id: `legacy-spread:${right?.id ?? spreadIndex}`,
      index: spreadIndex,
      source: "SINGLE_PAGE",
      right: right
        ? {
            id: right.id,
            kind: "IMAGE",
            imageUrl: right.imageUrl,
            thumbnailUrl: null,
            crop: "FULL_PAGE",
            label: `صفحهٔ ${index + 1}`,
            explicitBlank: false,
          }
        : blankLeaf(`legacy:${spreadIndex}:right`, `صفحهٔ خالی`),
      left: left
        ? {
            id: left.id,
            kind: "IMAGE",
            imageUrl: left.imageUrl,
            thumbnailUrl: null,
            crop: "FULL_PAGE",
            label: `صفحهٔ ${index + 2}`,
            explicitBlank: false,
          }
        : blankLeaf(`legacy:${spreadIndex}:left`, `صفحهٔ خالی`),
    });
  }
  return result;
}

type ReadingLike = Pick<ReadingDetailDTO, "syncPoints"> &
  Partial<Pick<ReadingDetailDTO, "cues">>;

/** Prefer stable V2 spread cues, collapsing legacy per-page points into visible spread cues. */
export function compileSpreadCues(
  reading: ReadingLike,
  spreads: ChildSpread[],
  pageMode: BookPageMode,
): ChildSpreadCue[] {
  const byId = new Map(spreads.map((spread) => [spread.id, spread.index]));
  const validIds = new Set(spreads.map((spread) => spread.id));
  const v2 = reading.cues
    ?.map((cue) => {
      const spreadIndex = byId.get(cue.spreadId) ?? cue.spreadIndex;
      const spread = spreads[spreadIndex];
      return spread && Number.isFinite(cue.timeSec)
        ? { spreadId: spread.id, spreadIndex, timeSec: Math.max(0, cue.timeSec) }
        : null;
    })
    .filter((cue): cue is ChildSpreadCue => cue !== null && validIds.has(cue.spreadId));

  if (v2?.length) {
    return dedupeCues(v2);
  }

  const legacy: ChildSpreadCue[] = [];
  for (const point of reading.syncPoints ?? []) {
    const spreadIndex =
      pageMode === "SINGLE_PAGE" ? Math.floor(point.pageIndex / 2) : point.pageIndex;
    const spread = spreads[spreadIndex];
    if (!spread || !Number.isFinite(point.timeSec)) continue;
    legacy.push({
      spreadId: spread.id,
      spreadIndex,
      timeSec: Math.max(0, point.timeSec),
    });
  }
  return dedupeCues(legacy);
}

function dedupeCues(cues: ChildSpreadCue[]): ChildSpreadCue[] {
  const earliest = new Map<number, ChildSpreadCue>();
  for (const cue of cues) {
    const current = earliest.get(cue.spreadIndex);
    if (!current || cue.timeSec < current.timeSec) earliest.set(cue.spreadIndex, cue);
  }
  return [...earliest.values()].sort((a, b) => a.timeSec - b.timeSec);
}

export function spreadIndexForTime(
  timeSec: number,
  cues: ChildSpreadCue[],
  spreadCount: number,
): number {
  let index = 0;
  for (const cue of cues) {
    if (cue.timeSec <= timeSec + 0.02) index = cue.spreadIndex;
    else break;
  }
  return Math.max(0, Math.min(index, Math.max(0, spreadCount - 1)));
}

export function legacyPageIndexForSpread(
  spreadIndex: number,
  pageMode: BookPageMode,
  spreads: ChildSpread[],
): number {
  if (pageMode === "DOUBLE_SPREAD") return Math.max(0, spreadIndex);

  const boundedIndex = Math.max(0, Math.min(spreadIndex, Math.max(0, spreads.length - 1)));
  let imageOrdinal = 0;
  let lastImageOrdinal = 0;
  for (let index = 0; index <= boundedIndex; index += 1) {
    const spread = spreads[index];
    if (!spread) break;
    const images = [spread.right, spread.left].filter((leaf) => leaf.kind === "IMAGE");
    if (index === boundedIndex && images.length > 0) return imageOrdinal;
    if (images.length > 0) lastImageOrdinal = imageOrdinal + images.length - 1;
    imageOrdinal += images.length;
  }

  // An all-blank alignment spread has no equivalent in the legacy IMAGE-only sequence.
  // Keep old clients on the nearest preceding image instead of inventing an out-of-range page.
  return lastImageOrdinal;
}

export function progressSpreadIndex(
  progress: { spreadId?: string | null; spreadIndex?: number; pageIndex: number },
  spreads: ChildSpread[],
  pageMode: BookPageMode,
): number {
  const byId = progress.spreadId
    ? spreads.findIndex((spread) => spread.id === progress.spreadId)
    : -1;
  const candidate =
    byId >= 0
      ? byId
      : Number.isInteger(progress.spreadIndex)
        ? (progress.spreadIndex as number)
        : legacySpreadIndexForPage(progress.pageIndex, pageMode, spreads);
  // Older local caches and partial rolling-deployment DTOs can lack a usable
  // numeric index. Never let that turn a reader counter or page-flip target into NaN.
  const safeCandidate = Number.isFinite(candidate) ? candidate : 0;
  return Math.max(0, Math.min(safeCandidate, Math.max(0, spreads.length - 1)));
}

/** Inverse of the IMAGE-only compatibility index, used for pre-V2 local/server checkpoints. */
export function legacySpreadIndexForPage(
  pageIndex: number,
  pageMode: BookPageMode,
  spreads: ChildSpread[],
): number {
  if (pageMode === "DOUBLE_SPREAD") return Math.max(0, pageIndex);
  const safePageIndex = Math.max(0, Math.trunc(pageIndex));
  let candidate = 0;
  for (let spreadIndex = 0; spreadIndex < spreads.length; spreadIndex += 1) {
    const ordinal = legacyPageIndexForSpread(spreadIndex, pageMode, spreads);
    if (ordinal > safePageIndex) break;
    candidate = spreadIndex;
  }
  return candidate;
}

/** Defense in depth for directly entered child URLs; API/library filtering is not enough. */
export function isChildReadingReady(
  book: Pick<BookDetailDTO, "id" | "schemaVersion" | "publicationStatus" | "layoutRevision">,
  reading: Pick<
    ReadingDetailDTO,
    "bookId" | "timingStatus" | "timedLayoutRevision" | "durationSec" | "cues"
  >,
  spreads: ChildSpread[],
  cues: ChildSpreadCue[],
): boolean {
  if (
    book.schemaVersion !== 2 ||
    book.publicationStatus !== "PUBLISHED" ||
    reading.bookId !== book.id ||
    reading.timingStatus !== "READY" ||
    reading.timedLayoutRevision !== book.layoutRevision ||
    spreads.length === 0 ||
    cues.length !== spreads.length ||
    reading.cues.length !== spreads.length
  ) {
    return false;
  }

  const spreadIds = new Set(spreads.map((spread) => spread.id));
  const cueIds = new Set(reading.cues.map((cue) => cue.spreadId));
  if (cueIds.size !== spreads.length || [...spreadIds].some((id) => !cueIds.has(id))) return false;

  const ordered = cues.slice().sort((a, b) => a.spreadIndex - b.spreadIndex);
  for (let index = 0; index < ordered.length; index += 1) {
    const cue = ordered[index];
    if (
      cue.spreadIndex !== index ||
      cue.spreadId !== spreads[index].id ||
      !Number.isFinite(cue.timeSec) ||
      cue.timeSec < 0 ||
      cue.timeSec > reading.durationSec ||
      (index === 0 && Math.abs(cue.timeSec) > 0.02) ||
      (index > 0 && cue.timeSec <= ordered[index - 1].timeSec)
    ) {
      return false;
    }
  }
  return true;
}
