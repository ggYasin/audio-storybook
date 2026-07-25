/** DTOs returned by the API and consumed by the client (media paths already resolved to URLs). */

export type GroupDTO = {
  id: string;
  name: string;
  theme: string;
  artUrl: string | null;
  bookCount: number;
  /** Books with at least one page and one playable reading; used only to simplify kid UI. */
  readyBookCount: number;
  sortOrder: number;
};

export type PageDTO = {
  id: string;
  index: number;
  imageUrl: string;
};

export type ReaderDTO = {
  id: string;
  name: string;
  photoUrl: string | null;
  readingCount: number;
  sortOrder: number;
};

export type ReadingSummaryDTO = {
  id: string;
  readerId: string;
  readerName: string;
  readerPhotoUrl: string | null;
  audioUrl: string;
  durationSec: number;
  pageCount: number;
};

export type SyncPointDTO = {
  pageIndex: number;
  timeSec: number;
};

export type ReadingDetailDTO = ReadingSummaryDTO & {
  bookId: string;
  syncPoints: SyncPointDTO[];
};

export type BookSummaryDTO = {
  id: string;
  name: string;
  coverUrl: string | null;
  pageCount: number;
  readingCount: number;
  sortOrder: number;
};

export type StoryLibraryItemDTO = BookSummaryDTO & {
  groupId: string;
  groupName: string;
  groupTheme: string;
};

export type BookDetailDTO = BookSummaryDTO & {
  description: string;
  groupId: string;
  groupName: string;
  groupTheme: string;
  pages: PageDTO[];
  readings: ReadingSummaryDTO[];
};

/** The one unfinished story shown as a friendly “continue” shortcut on kid home. */
export type ContinueStoryDTO = {
  bookId: string;
  readingId: string;
  bookName: string;
  coverUrl: string | null;
  groupId: string;
  groupName: string;
  groupTheme: string;
  readerName: string;
  readerPhotoUrl: string | null;
  positionSec: number;
  pageIndex: number;
  pageCount: number;
  durationSec: number;
  completed: boolean;
  updatedAt: string;
};

export type PlaybackProgressInput = {
  readingId: string;
  positionSec: number;
  pageIndex: number;
  completed?: boolean;
};
