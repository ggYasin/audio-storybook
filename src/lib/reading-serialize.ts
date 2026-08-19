import { mediaUrl } from "./media";
import type { ReadingDetailDTO } from "./types";

type ReadingWithRelations = {
  id: string;
  bookId: string;
  readerId: string;
  audioPath: string;
  durationSec: number;
  timingStatus: "DRAFT" | "READY" | "NEEDS_REVIEW";
  timedLayoutRevision: number;
  reader: { name: string; photoPath: string | null };
  syncPoints: { pageIndex: number; timeSec: number }[];
  spreadCues: {
    spreadId: string | null;
    timeSec: number;
    spreadIndexSnapshot: number;
    spreadSignature: string;
    spread: { index: number } | null;
  }[];
  book: { _count: { pages: number; spreads: number } };
};

export function serializeReadingDetail(r: ReadingWithRelations): ReadingDetailDTO {
  return {
    id: r.id,
    bookId: r.bookId,
    readerId: r.readerId,
    readerName: r.reader.name,
    readerPhotoUrl: mediaUrl(r.reader.photoPath),
    audioUrl: mediaUrl(r.audioPath) as string,
    durationSec: r.durationSec,
    pageCount: r.book._count.pages,
    spreadCount: r.book._count.spreads,
    timingStatus: r.timingStatus,
    timedLayoutRevision: r.timedLayoutRevision,
    syncPoints: r.syncPoints
      .slice()
      .sort((a, b) => a.pageIndex - b.pageIndex)
      .map((sp) => ({ pageIndex: sp.pageIndex, timeSec: sp.timeSec })),
    cues: r.spreadCues
      .filter(
        (cue): cue is typeof cue & { spreadId: string; spread: { index: number } } =>
          Boolean(cue.spreadId && cue.spread),
      )
      .slice()
      .sort((a, b) => a.spread.index - b.spread.index)
      .map((cue) => ({
        spreadId: cue.spreadId,
        spreadIndex: cue.spread.index,
        timeSec: cue.timeSec,
      })),
    cueSuggestions: r.spreadCues
      .filter((cue) => cue.spreadId === null || cue.spread === null)
      .sort((a, b) => a.spreadIndexSnapshot - b.spreadIndexSnapshot)
      .map((cue) => ({
        previousSpreadIndex: cue.spreadIndexSnapshot,
        timeSec: cue.timeSec,
        spreadSignature: cue.spreadSignature,
      })),
  };
}
