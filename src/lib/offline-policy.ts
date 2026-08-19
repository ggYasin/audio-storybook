import type {
  BookDetailDTO,
  ReadingDetailDTO,
  ReadingSummaryDTO,
} from "./types";

export function playableReadingSummaries(book: BookDetailDTO): ReadingSummaryDTO[] {
  return book.readings.filter(
    (reading) =>
      reading.timingStatus === "READY" &&
      reading.timedLayoutRevision === book.layoutRevision,
  );
}

/** Only actual reader images are required; blank slots and thumbnails never become fetches. */
export function requiredBookImageUrls(book: BookDetailDTO): string[] {
  const spreadImages = book.spreads.flatMap((spread) =>
    [spread.right, spread.left, spread.full].flatMap((item) =>
      item?.kind === "IMAGE" && item.imageUrl ? [item.imageUrl] : [],
    ),
  );
  return [...new Set(spreadImages)];
}

export function bookMediaUrls(book: BookDetailDTO): string[] {
  return [
    ...new Set(
      [book.coverUrl, ...requiredBookImageUrls(book)].filter(
        (url): url is string => Boolean(url),
      ),
    ),
  ];
}

export function readingMediaUrls(reading: {
  audioUrl: string;
  readerPhotoUrl: string | null;
}): string[] {
  return [reading.audioUrl, reading.readerPhotoUrl].filter(
    (url): url is string => Boolean(url),
  );
}

export function isReadingDetailPlayableForBook(
  book: BookDetailDTO,
  reading: ReadingDetailDTO,
): boolean {
  if (
    book.publicationStatus !== "PUBLISHED" ||
    reading.bookId !== book.id ||
    reading.timingStatus !== "READY" ||
    reading.timedLayoutRevision !== book.layoutRevision ||
    !Number.isFinite(reading.durationSec) ||
    reading.durationSec < 0 ||
    !reading.audioUrl
  ) {
    return false;
  }
  const summary = playableReadingSummaries(book).find((item) => item.id === reading.id);
  if (
    !summary ||
    summary.audioUrl !== reading.audioUrl ||
    summary.durationSec !== reading.durationSec ||
    summary.spreadCount !== book.spreads.length
  ) {
    return false;
  }

  const orderedSpreads = book.spreads.slice().sort((a, b) => a.index - b.index);
  const spreadIds = new Set(orderedSpreads.map((spread) => spread.id));
  const cues = reading.cues.slice().sort((a, b) => a.spreadIndex - b.spreadIndex);
  if (
    spreadIds.size === 0 ||
    cues.length !== spreadIds.size ||
    new Set(cues.map((cue) => cue.spreadId)).size !== cues.length ||
    cues.some((cue) => !spreadIds.has(cue.spreadId))
  ) {
    return false;
  }

  let previousTime = -1;
  for (const [index, cue] of cues.entries()) {
    if (
      cue.spreadIndex !== index ||
      cue.spreadId !== orderedSpreads[index]?.id ||
      !Number.isFinite(cue.timeSec) ||
      cue.timeSec < 0 ||
      cue.timeSec > reading.durationSec + 0.01 ||
      cue.timeSec <= previousTime ||
      (index === 0 && Math.abs(cue.timeSec) > 0.01)
    ) {
      return false;
    }
    previousTime = cue.timeSec;
  }
  return true;
}

export function unreferencedMediaUrls(
  candidates: Iterable<string>,
  remainingReferences: Iterable<string>,
): string[] {
  const referenced = new Set(remainingReferences);
  return [...new Set(candidates)].filter((url) => !referenced.has(url));
}
