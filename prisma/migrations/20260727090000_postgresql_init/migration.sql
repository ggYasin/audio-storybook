-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Group" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "theme" TEXT NOT NULL DEFAULT 'night',
    "artPath" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Group_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Group_sortOrder_check" CHECK ("sortOrder" >= 0)
);

-- CreateTable
CREATE TABLE "Book" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "coverPath" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "groupId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Book_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Book_sortOrder_check" CHECK ("sortOrder" >= 0)
);

-- CreateTable
CREATE TABLE "Page" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "imagePath" TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Page_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReaderProfile" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "photoPath" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "ReaderProfile_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ReaderProfile_sortOrder_check" CHECK ("sortOrder" >= 0)
);

-- CreateTable
CREATE TABLE "Reading" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "readerId" TEXT NOT NULL,
    "audioPath" TEXT NOT NULL,
    "durationSec" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Reading_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Reading_durationSec_check" CHECK (
        "durationSec" >= 0
        AND "durationSec" <> 'Infinity'::double precision
        AND "durationSec" <> 'NaN'::double precision
    )
);

-- CreateTable
CREATE TABLE "SyncPoint" (
    "id" TEXT NOT NULL,
    "readingId" TEXT NOT NULL,
    "pageIndex" INTEGER NOT NULL,
    "timeSec" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SyncPoint_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SyncPoint_pageIndex_check" CHECK ("pageIndex" >= 0),
    CONSTRAINT "SyncPoint_timeSec_check" CHECK (
        "timeSec" >= 0
        AND "timeSec" <> 'Infinity'::double precision
        AND "timeSec" <> 'NaN'::double precision
    )
);

-- CreateTable
CREATE TABLE "PlaybackProgress" (
    "id" TEXT NOT NULL,
    "readingId" TEXT NOT NULL,
    "positionSec" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "pageIndex" INTEGER NOT NULL DEFAULT 0,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PlaybackProgress_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PlaybackProgress_positionSec_check" CHECK (
        "positionSec" >= 0
        AND "positionSec" <> 'Infinity'::double precision
        AND "positionSec" <> 'NaN'::double precision
    ),
    CONSTRAINT "PlaybackProgress_pageIndex_check" CHECK ("pageIndex" >= 0)
);

-- CreateIndex
CREATE INDEX "Group_sortOrder_createdAt_idx" ON "Group"("sortOrder", "createdAt")
WHERE ("deletedAt" IS NULL);

-- CreateIndex
CREATE INDEX "Book_groupId_idx" ON "Book"("groupId");

-- CreateIndex
CREATE INDEX "Book_groupId_sortOrder_idx" ON "Book"("groupId", "sortOrder")
WHERE ("deletedAt" IS NULL);

-- CreateIndex
CREATE INDEX "Book_updatedAt_createdAt_idx" ON "Book"("updatedAt" DESC, "createdAt" DESC)
WHERE ("deletedAt" IS NULL);

-- CreateIndex
CREATE INDEX "Page_bookId_idx" ON "Page"("bookId");

-- CreateIndex
CREATE UNIQUE INDEX "Page_bookId_index_key" ON "Page"("bookId", "index");

-- CreateIndex
CREATE INDEX "ReaderProfile_sortOrder_createdAt_idx" ON "ReaderProfile"("sortOrder", "createdAt")
WHERE ("deletedAt" IS NULL);

-- CreateIndex
CREATE INDEX "Reading_bookId_idx" ON "Reading"("bookId");

-- CreateIndex
CREATE INDEX "Reading_readerId_idx" ON "Reading"("readerId");

-- CreateIndex
CREATE INDEX "Reading_bookId_createdAt_idx" ON "Reading"("bookId", "createdAt")
WHERE ("deletedAt" IS NULL);

-- CreateIndex
CREATE INDEX "Reading_readerId_createdAt_idx" ON "Reading"("readerId", "createdAt")
WHERE ("deletedAt" IS NULL);

-- CreateIndex
CREATE INDEX "SyncPoint_readingId_idx" ON "SyncPoint"("readingId");

-- CreateIndex
CREATE UNIQUE INDEX "SyncPoint_readingId_pageIndex_key" ON "SyncPoint"("readingId", "pageIndex");

-- CreateIndex
CREATE UNIQUE INDEX "PlaybackProgress_readingId_key" ON "PlaybackProgress"("readingId");

-- CreateIndex
CREATE INDEX "PlaybackProgress_updatedAt_idx" ON "PlaybackProgress"("updatedAt" DESC)
WHERE ("completed" = false);

-- AddForeignKey
ALTER TABLE "Book" ADD CONSTRAINT "Book_groupId_fkey"
FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Page" ADD CONSTRAINT "Page_bookId_fkey"
FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reading" ADD CONSTRAINT "Reading_bookId_fkey"
FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reading" ADD CONSTRAINT "Reading_readerId_fkey"
FOREIGN KEY ("readerId") REFERENCES "ReaderProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncPoint" ADD CONSTRAINT "SyncPoint_readingId_fkey"
FOREIGN KEY ("readingId") REFERENCES "Reading"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlaybackProgress" ADD CONSTRAINT "PlaybackProgress_readingId_fkey"
FOREIGN KEY ("readingId") REFERENCES "Reading"("id") ON DELETE CASCADE ON UPDATE CASCADE;
