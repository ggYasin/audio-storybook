import { mediaUrl } from "./media";
import type { ReadingDetailDTO } from "./types";

type ReadingWithRelations = {
  id: string;
  bookId: string;
  readerId: string;
  audioPath: string;
  durationSec: number;
  reader: { name: string; photoPath: string | null };
  syncPoints: { pageIndex: number; timeSec: number }[];
  book: { _count: { pages: number } };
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
    syncPoints: r.syncPoints
      .slice()
      .sort((a, b) => a.pageIndex - b.pageIndex)
      .map((sp) => ({ pageIndex: sp.pageIndex, timeSec: sp.timeSec })),
  };
}
