-- CreateTable
CREATE TABLE "PlaybackProgress" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "readingId" TEXT NOT NULL,
    "positionSec" REAL NOT NULL DEFAULT 0,
    "pageIndex" INTEGER NOT NULL DEFAULT 0,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PlaybackProgress_readingId_fkey" FOREIGN KEY ("readingId") REFERENCES "Reading" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "PlaybackProgress_readingId_key" ON "PlaybackProgress"("readingId");

-- CreateIndex
CREATE INDEX "PlaybackProgress_completed_updatedAt_idx" ON "PlaybackProgress"("completed", "updatedAt");
