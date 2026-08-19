import { mediaUrl } from "./media";
import type {
  BookDetailDTO,
  BookSpreadDTO,
  BookSummaryDTO,
  GroupDTO,
  PageDTO,
  ReaderDTO,
  ReadingSummaryDTO,
  StoryLibraryItemDTO,
} from "./types";

/** Prisma → DTO mappers. Kept in one place so media-path→URL resolution is consistent. */

type PrismaGroup = {
  id: string;
  name: string;
  theme: string;
  artPath: string | null;
  sortOrder: number;
  _count?: { books: number };
};

export function serializeGroup(
  g: PrismaGroup,
  bookCount?: number,
  readyBookCount?: number,
): GroupDTO {
  return {
    id: g.id,
    name: g.name,
    theme: g.theme,
    artUrl: mediaUrl(g.artPath),
    bookCount: bookCount ?? g._count?.books ?? 0,
    readyBookCount: readyBookCount ?? bookCount ?? g._count?.books ?? 0,
    sortOrder: g.sortOrder,
  };
}

type PrismaReader = {
  id: string;
  name: string;
  photoPath: string | null;
  sortOrder: number;
  _count?: { readings: number };
};

export function serializeReader(r: PrismaReader, readingCount?: number): ReaderDTO {
  return {
    id: r.id,
    name: r.name,
    photoUrl: mediaUrl(r.photoPath),
    readingCount: readingCount ?? r._count?.readings ?? 0,
    sortOrder: r.sortOrder,
  };
}

type PrismaPage = {
  id: string;
  index: number;
  imagePath: string | null;
  thumbnailPath?: string | null;
  side?: "RIGHT" | "LEFT" | "FULL";
  kind?: "IMAGE" | "BLANK";
  blankRole?: "ALIGNMENT" | "PADDING" | null;
  gutterRatio?: number | null;
};

export function serializePage(p: PrismaPage & { imagePath: string }): PageDTO {
  return { id: p.id, index: p.index, imageUrl: mediaUrl(p.imagePath) as string };
}

function serializePageItem(p: PrismaPage) {
  return {
    id: p.id,
    index: p.index,
    side: p.side ?? "RIGHT",
    kind: p.kind ?? "IMAGE",
    blankRole: p.blankRole ?? null,
    imageUrl: mediaUrl(p.imagePath),
    thumbnailUrl: mediaUrl(p.thumbnailPath ?? null),
    gutterRatio: p.gutterRatio ?? null,
  };
}

type PrismaSpread = { id: string; index: number; pages: PrismaPage[] };

export function serializeSpread(spread: PrismaSpread): BookSpreadDTO {
  const bySide = new Map(spread.pages.map((page) => [page.side, serializePageItem(page)]));
  return {
    id: spread.id,
    index: spread.index,
    right: bySide.get("RIGHT") ?? null,
    left: bySide.get("LEFT") ?? null,
    full: bySide.get("FULL") ?? null,
  };
}

type PrismaReadingWithReader = {
  id: string;
  readerId: string;
  audioPath: string;
  durationSec: number;
  reader: { name: string; photoPath: string | null };
  timingStatus?: "DRAFT" | "READY" | "NEEDS_REVIEW";
  timedLayoutRevision?: number;
};

export function serializeReadingSummary(
  r: PrismaReadingWithReader,
  pageCount: number,
  spreadCount = pageCount,
): ReadingSummaryDTO {
  return {
    id: r.id,
    readerId: r.readerId,
    readerName: r.reader.name,
    readerPhotoUrl: mediaUrl(r.reader.photoPath),
    audioUrl: mediaUrl(r.audioPath) as string,
    durationSec: r.durationSec,
    pageCount,
    spreadCount,
    timingStatus: r.timingStatus ?? "DRAFT",
    timedLayoutRevision: r.timedLayoutRevision ?? 1,
  };
}

type PrismaBook = {
  id: string;
  name: string;
  coverPath: string | null;
  sortOrder: number;
  pageMode?: "SINGLE_PAGE" | "DOUBLE_SPREAD";
  publicationStatus?: "DRAFT" | "PUBLISHED";
  layoutRevision?: number;
  contentRevision?: number;
  _count?: { pages: number; spreads?: number; readings: number };
};

export function serializeBookSummary(
  b: PrismaBook,
  pageCount?: number,
  readingCount?: number,
  spreadCount?: number,
): BookSummaryDTO {
  const resolvedPageCount = pageCount ?? b._count?.pages ?? 0;
  return {
    id: b.id,
    name: b.name,
    coverUrl: mediaUrl(b.coverPath),
    pageCount: resolvedPageCount,
    imageCount: resolvedPageCount,
    spreadCount: spreadCount ?? b._count?.spreads ?? resolvedPageCount,
    pageMode: b.pageMode ?? "SINGLE_PAGE",
    publicationStatus: b.publicationStatus ?? "DRAFT",
    layoutRevision: b.layoutRevision ?? 1,
    contentRevision: b.contentRevision ?? 1,
    readingCount: readingCount ?? b._count?.readings ?? 0,
    sortOrder: b.sortOrder,
  };
}

export function serializeStoryLibraryItem(
  b: PrismaBook & { groupId: string; group: { name: string; theme: string } },
  pageCount?: number,
  readingCount?: number,
  spreadCount?: number,
): StoryLibraryItemDTO {
  return {
    ...serializeBookSummary(b, pageCount, readingCount, spreadCount),
    groupId: b.groupId,
    groupName: b.group.name,
    groupTheme: b.group.theme,
  };
}

export function serializeBookDetail(
  b: PrismaBook & {
    description: string;
    groupId: string;
    group: { name: string; theme: string };
    pages: PrismaPage[];
    spreads: PrismaSpread[];
    readings: PrismaReadingWithReader[];
  },
): BookDetailDTO {
  const imagePages = b.pages.filter(
    (page): page is PrismaPage & { imagePath: string } =>
      (page.kind ?? "IMAGE") === "IMAGE" && Boolean(page.imagePath),
  );
  const pageCount = imagePages.length;
  const spreadCount = b.spreads.length;
  return {
    ...serializeBookSummary(b, pageCount, b.readings.length, spreadCount),
    schemaVersion: 2,
    description: b.description,
    groupId: b.groupId,
    groupName: b.group.name,
    groupTheme: b.group.theme,
    pages: imagePages.map(serializePage),
    spreads: b.spreads.map(serializeSpread),
    readings: b.readings.map((r) => serializeReadingSummary(r, pageCount, spreadCount)),
  };
}
