import { mediaUrl } from "./media";
import type {
  BookDetailDTO,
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

type PrismaPage = { id: string; index: number; imagePath: string };

export function serializePage(p: PrismaPage): PageDTO {
  return { id: p.id, index: p.index, imageUrl: mediaUrl(p.imagePath) as string };
}

type PrismaReadingWithReader = {
  id: string;
  readerId: string;
  audioPath: string;
  durationSec: number;
  reader: { name: string; photoPath: string | null };
};

export function serializeReadingSummary(
  r: PrismaReadingWithReader,
  pageCount: number,
): ReadingSummaryDTO {
  return {
    id: r.id,
    readerId: r.readerId,
    readerName: r.reader.name,
    readerPhotoUrl: mediaUrl(r.reader.photoPath),
    audioUrl: mediaUrl(r.audioPath) as string,
    durationSec: r.durationSec,
    pageCount,
  };
}

type PrismaBook = {
  id: string;
  name: string;
  coverPath: string | null;
  sortOrder: number;
  _count?: { pages: number; readings: number };
};

export function serializeBookSummary(
  b: PrismaBook,
  pageCount?: number,
  readingCount?: number,
): BookSummaryDTO {
  return {
    id: b.id,
    name: b.name,
    coverUrl: mediaUrl(b.coverPath),
    pageCount: pageCount ?? b._count?.pages ?? 0,
    readingCount: readingCount ?? b._count?.readings ?? 0,
    sortOrder: b.sortOrder,
  };
}

export function serializeStoryLibraryItem(
  b: PrismaBook & { groupId: string; group: { name: string; theme: string } },
  pageCount?: number,
  readingCount?: number,
): StoryLibraryItemDTO {
  return {
    ...serializeBookSummary(b, pageCount, readingCount),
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
    readings: PrismaReadingWithReader[];
  },
): BookDetailDTO {
  const pageCount = b.pages.length;
  return {
    ...serializeBookSummary(b, pageCount, b.readings.length),
    description: b.description,
    groupId: b.groupId,
    groupName: b.group.name,
    groupTheme: b.group.theme,
    pages: b.pages.map(serializePage),
    readings: b.readings.map((r) => serializeReadingSummary(r, pageCount)),
  };
}
