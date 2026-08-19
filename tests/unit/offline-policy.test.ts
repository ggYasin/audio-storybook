import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BookDetailDTO, PageItemDTO, ReadingDetailDTO } from "../../src/lib/types";
import {
  bookMediaUrls,
  isReadingDetailPlayableForBook,
  playableReadingSummaries,
  requiredBookImageUrls,
  unreferencedMediaUrls,
} from "../../src/lib/offline-policy";

const item = (
  id: string,
  side: "RIGHT" | "LEFT" | "FULL",
  imageUrl: string | null,
  kind: "IMAGE" | "BLANK" = imageUrl ? "IMAGE" : "BLANK",
): PageItemDTO => ({
  id,
  index: 0,
  side,
  kind,
  blankRole: kind === "BLANK" ? "ALIGNMENT" : null,
  imageUrl,
  thumbnailUrl: imageUrl ? `${imageUrl}-thumb` : null,
  gutterRatio: side === "FULL" ? 0.5 : null,
});

const readySummary = {
  id: "reading-ready",
  readerId: "reader",
  readerName: "راوی",
  readerPhotoUrl: "/avatar/shared.jpg",
  audioUrl: "/audio/ready.mp3",
  durationSec: 20,
  pageCount: 3,
  spreadCount: 2,
  timingStatus: "READY" as const,
  timedLayoutRevision: 4,
};

const book: BookDetailDTO = {
  schemaVersion: 2,
  id: "book",
  name: "کتاب",
  description: "",
  coverUrl: "/cover.jpg",
  groupId: "group",
  groupName: "گروه",
  groupTheme: "night",
  pageMode: "SINGLE_PAGE",
  publicationStatus: "PUBLISHED",
  layoutRevision: 4,
  contentRevision: 9,
  sortOrder: 0,
  pageCount: 3,
  imageCount: 3,
  spreadCount: 2,
  readingCount: 2,
  pages: [
    { id: "p0", index: 0, imageUrl: "/page-a.jpg" },
    { id: "p1", index: 1, imageUrl: "/page-b.jpg" },
    { id: "p2", index: 2, imageUrl: "/page-c.jpg" },
  ],
  spreads: [
    {
      id: "s0",
      index: 0,
      right: item("p0", "RIGHT", "/page-a.jpg"),
      left: item("blank", "LEFT", null),
      full: null,
    },
    {
      id: "s1",
      index: 1,
      right: item("p1", "RIGHT", "/page-b.jpg"),
      left: item("p2", "LEFT", "/page-c.jpg"),
      full: null,
    },
  ],
  readings: [
    readySummary,
    { ...readySummary, id: "reading-draft", timingStatus: "DRAFT" },
  ],
};

const reading: ReadingDetailDTO = {
  ...readySummary,
  bookId: book.id,
  syncPoints: [],
  cues: [
    { spreadId: "s0", spreadIndex: 0, timeSec: 0 },
    { spreadId: "s1", spreadIndex: 1, timeSec: 8 },
  ],
  cueSuggestions: [],
};

describe("offline V2 package policy", () => {
  it("selects only current READY readings", () => {
    assert.deepEqual(playableReadingSummaries(book).map((item) => item.id), ["reading-ready"]);
  });

  it("collects canonical image slots without blanks, thumbnails, or duplicates", () => {
    assert.deepEqual(requiredBookImageUrls(book), [
      "/page-a.jpg",
      "/page-b.jpg",
      "/page-c.jpg",
    ]);
    assert.deepEqual(bookMediaUrls(book), [
      "/cover.jpg",
      "/page-a.jpg",
      "/page-b.jpg",
      "/page-c.jpg",
    ]);
    assert.deepEqual(requiredBookImageUrls({ ...book, spreads: [] }), []);
  });

  it("requires a published book and one valid stable cue per spread", () => {
    assert.equal(isReadingDetailPlayableForBook(book, reading), true);
    assert.equal(isReadingDetailPlayableForBook(book, { ...reading, cues: reading.cues.slice(0, 1) }), false);
    assert.equal(
      isReadingDetailPlayableForBook(book, {
        ...reading,
        cues: [
          { spreadId: "s1", spreadIndex: 0, timeSec: 0 },
          { spreadId: "s0", spreadIndex: 1, timeSec: 8 },
        ],
      }),
      false,
    );
    assert.equal(
      isReadingDetailPlayableForBook(book, { ...reading, timedLayoutRevision: 3 }),
      false,
    );
    assert.equal(
      isReadingDetailPlayableForBook({ ...book, publicationStatus: "DRAFT" }, reading),
      false,
    );
  });

  it("does not delete media still referenced by another package", () => {
    assert.deepEqual(
      unreferencedMediaUrls(
        ["/avatar/shared.jpg", "/audio/removed.mp3", "/audio/removed.mp3"],
        ["/avatar/shared.jpg", "/page-a.jpg"],
      ),
      ["/audio/removed.mp3"],
    );
  });
});
