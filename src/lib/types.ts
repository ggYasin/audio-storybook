/** DTOs returned by the API and consumed by the client (media paths already resolved to URLs). */

export type BookPageMode = "SINGLE_PAGE" | "DOUBLE_SPREAD";
export type BookPublicationStatus = "DRAFT" | "PUBLISHED";
export type SpreadSide = "RIGHT" | "LEFT" | "FULL";
export type PageKind = "IMAGE" | "BLANK";
export type BlankRole = "ALIGNMENT" | "PADDING";
export type ReadingTimingStatus = "DRAFT" | "READY" | "NEEDS_REVIEW";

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

export type PageItemDTO = {
  id: string;
  index: number;
  side: SpreadSide;
  kind: PageKind;
  blankRole: BlankRole | null;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  gutterRatio: number | null;
};

export type BookSpreadDTO = {
  id: string;
  index: number;
  right: PageItemDTO | null;
  left: PageItemDTO | null;
  full: PageItemDTO | null;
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
  spreadCount: number;
  timingStatus: ReadingTimingStatus;
  timedLayoutRevision: number;
};

export type SyncPointDTO = {
  pageIndex: number;
  timeSec: number;
};

export type SpreadCueDTO = {
  spreadId: string;
  spreadIndex: number;
  timeSec: number;
};

export type CueSuggestionDTO = {
  previousSpreadIndex: number;
  timeSec: number;
  spreadSignature: string;
};

export type ReadingDetailDTO = ReadingSummaryDTO & {
  bookId: string;
  syncPoints: SyncPointDTO[];
  cues: SpreadCueDTO[];
  cueSuggestions: CueSuggestionDTO[];
};

export type BookSummaryDTO = {
  id: string;
  name: string;
  coverUrl: string | null;
  pageCount: number;
  spreadCount: number;
  imageCount: number;
  pageMode: BookPageMode;
  publicationStatus: BookPublicationStatus;
  layoutRevision: number;
  contentRevision: number;
  readingCount: number;
  sortOrder: number;
};

export type StoryLibraryItemDTO = BookSummaryDTO & {
  groupId: string;
  groupName: string;
  groupTheme: string;
};

export type BookDetailDTO = BookSummaryDTO & {
  schemaVersion: 2;
  description: string;
  groupId: string;
  groupName: string;
  groupTheme: string;
  pages: PageDTO[];
  spreads: BookSpreadDTO[];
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
  spreadId: string | null;
  spreadIndex: number;
  spreadCount: number;
  layoutRevision: number;
  durationSec: number;
  completed: boolean;
  updatedAt: string;
};

export type PlaybackProgressInput = {
  readingId: string;
  positionSec: number;
  pageIndex: number;
  spreadId?: string;
  spreadIndex?: number;
  layoutRevision?: number;
  completed?: boolean;
};
