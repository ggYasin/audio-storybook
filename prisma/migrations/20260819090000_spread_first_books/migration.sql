-- Spread-first book contract. This is intentionally expand/backfill: legacy page-index columns
-- remain available for one compatibility release.

CREATE TYPE "BookPageMode" AS ENUM ('SINGLE_PAGE', 'DOUBLE_SPREAD');
CREATE TYPE "BookPublicationStatus" AS ENUM ('DRAFT', 'PUBLISHED');
CREATE TYPE "SpreadSide" AS ENUM ('RIGHT', 'LEFT', 'FULL');
CREATE TYPE "PageKind" AS ENUM ('IMAGE', 'BLANK');
CREATE TYPE "BlankRole" AS ENUM ('ALIGNMENT', 'PADDING');
CREATE TYPE "ReadingTimingStatus" AS ENUM ('DRAFT', 'READY', 'NEEDS_REVIEW');

ALTER TABLE "Book"
  ADD COLUMN "pageMode" "BookPageMode" NOT NULL DEFAULT 'SINGLE_PAGE',
  ADD COLUMN "layoutRevision" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "contentRevision" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "publicationStatus" "BookPublicationStatus" NOT NULL DEFAULT 'DRAFT';

CREATE TABLE "BookSpread" (
  "id" TEXT NOT NULL,
  "bookId" TEXT NOT NULL,
  "index" INTEGER NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "BookSpread_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BookSpread_index_check" CHECK ("index" >= 0)
);

ALTER TABLE "Page" ALTER COLUMN "imagePath" DROP NOT NULL;
ALTER TABLE "Page"
  ADD COLUMN "spreadId" TEXT,
  ADD COLUMN "side" "SpreadSide" NOT NULL DEFAULT 'RIGHT',
  ADD COLUMN "kind" "PageKind" NOT NULL DEFAULT 'IMAGE',
  ADD COLUMN "blankRole" "BlankRole",
  ADD COLUMN "originalImagePath" TEXT,
  ADD COLUMN "thumbnailPath" TEXT,
  ADD COLUMN "width" INTEGER,
  ADD COLUMN "height" INTEGER,
  ADD COLUMN "mimeType" TEXT,
  ADD COLUMN "byteSize" INTEGER,
  ADD COLUMN "checksum" TEXT,
  ADD COLUMN "editRecipe" JSONB,
  ADD COLUMN "gutterRatio" DOUBLE PRECISION,
  ADD COLUMN "processingVersion" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "clientImportId" TEXT;

ALTER TABLE "Reading"
  ADD COLUMN "timedLayoutRevision" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "timingStatus" "ReadingTimingStatus" NOT NULL DEFAULT 'DRAFT';

CREATE TABLE "SpreadCue" (
  "id" TEXT NOT NULL,
  "readingId" TEXT NOT NULL,
  "spreadId" TEXT,
  "timeSec" DOUBLE PRECISION NOT NULL,
  "spreadIndexSnapshot" INTEGER NOT NULL,
  "spreadSignature" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "SpreadCue_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SpreadCue_timeSec_check" CHECK (
    "timeSec" >= 0
    AND "timeSec" <> 'Infinity'::double precision
    AND "timeSec" <> '-Infinity'::double precision
    AND "timeSec" <> 'NaN'::double precision
  ),
  CONSTRAINT "SpreadCue_spreadIndexSnapshot_check" CHECK ("spreadIndexSnapshot" >= 0)
);

ALTER TABLE "PlaybackProgress"
  ADD COLUMN "spreadId" TEXT,
  ADD COLUMN "layoutRevision" INTEGER NOT NULL DEFAULT 1;

-- Existing books are all single-page books. Pair their ordered page images into stable spreads.
INSERT INTO "BookSpread" ("id", "bookId", "index", "createdAt", "updatedAt")
SELECT
  'spr_' || md5(p."bookId" || ':' || (p."index" / 2)::text),
  p."bookId",
  p."index" / 2,
  MIN(p."createdAt"),
  CURRENT_TIMESTAMP
FROM "Page" p
GROUP BY p."bookId", p."index" / 2;

UPDATE "Page" p
SET
  "spreadId" = 'spr_' || md5(p."bookId" || ':' || (p."index" / 2)::text),
  "side" = CASE WHEN p."index" % 2 = 0 THEN 'RIGHT'::"SpreadSide" ELSE 'LEFT'::"SpreadSide" END;

-- An odd single-page book gets a server-managed final padding page. Its legacy image count is
-- still calculated from IMAGE rows, so old clients do not mistake this for captured content.
INSERT INTO "Page" (
  "id", "bookId", "spreadId", "side", "kind", "blankRole", "imagePath", "index",
  "processingVersion", "createdAt", "updatedAt"
)
SELECT
  'pad_' || md5(b."id" || ':' || COUNT(p."id")::text),
  b."id",
  'spr_' || md5(b."id" || ':' || (COUNT(p."id") / 2)::text),
  'LEFT'::"SpreadSide",
  'BLANK'::"PageKind",
  'PADDING'::"BlankRole",
  NULL,
  COUNT(p."id")::integer,
  1,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "Book" b
JOIN "Page" p ON p."bookId" = b."id" AND p."kind" = 'IMAGE'
GROUP BY b."id"
HAVING COUNT(p."id") % 2 = 1;

-- Collapse legacy page timestamps to the earliest page timestamp in each visible spread.
WITH spread_signatures AS (
  SELECT
    s."id" AS "spreadId",
    md5(string_agg(p."id", ',' ORDER BY CASE p."side" WHEN 'RIGHT' THEN 0 WHEN 'LEFT' THEN 1 ELSE 2 END)) AS signature
  FROM "BookSpread" s
  JOIN "Page" p ON p."spreadId" = s."id"
  GROUP BY s."id"
), collapsed AS (
  SELECT DISTINCT ON (sp."readingId", s."id")
    sp."readingId",
    s."id" AS "spreadId",
    s."index" AS "spreadIndex",
    sp."timeSec",
    sig.signature
  FROM "SyncPoint" sp
  JOIN "Reading" r ON r."id" = sp."readingId"
  JOIN "BookSpread" s ON s."bookId" = r."bookId" AND s."index" = sp."pageIndex" / 2
  JOIN spread_signatures sig ON sig."spreadId" = s."id"
  ORDER BY sp."readingId", s."id", sp."pageIndex" ASC
)
INSERT INTO "SpreadCue" (
  "id", "readingId", "spreadId", "timeSec", "spreadIndexSnapshot", "spreadSignature",
  "createdAt", "updatedAt"
)
SELECT
  'cue_' || md5(c."readingId" || ':' || c."spreadId"),
  c."readingId",
  c."spreadId",
  c."timeSec",
  c."spreadIndex",
  c.signature,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM collapsed c;

-- A migrated reading is ready only when every spread has one valid, increasing cue and spread 0
-- starts at zero. Incomplete legacy timing is retained but explicitly requires review.
WITH cue_order AS (
  SELECT
    sc."readingId",
    sc."timeSec",
    sc."spreadIndexSnapshot",
    lag(sc."timeSec") OVER (
      PARTITION BY sc."readingId" ORDER BY sc."spreadIndexSnapshot"
    ) AS previous_time
  FROM "SpreadCue" sc
), cue_quality AS (
  SELECT
    r."id" AS "readingId",
    COUNT(DISTINCT s."id") AS spread_count,
    COUNT(DISTINCT sc."spreadId") AS cue_count,
    COALESCE(bool_and(co.previous_time IS NULL OR co."timeSec" > co.previous_time), false) AS increasing,
    COALESCE(bool_and(co."timeSec" <= r."durationSec" + 0.01), false) AS in_range,
    COALESCE(bool_or(co."spreadIndexSnapshot" = 0 AND abs(co."timeSec") <= 0.01), false) AS starts_zero
  FROM "Reading" r
  LEFT JOIN "BookSpread" s ON s."bookId" = r."bookId"
  LEFT JOIN "SpreadCue" sc ON sc."readingId" = r."id" AND sc."spreadId" = s."id"
  LEFT JOIN cue_order co ON co."readingId" = r."id" AND co."spreadIndexSnapshot" = s."index"
  GROUP BY r."id"
)
UPDATE "Reading" r
SET "timingStatus" = CASE
  WHEN q.spread_count > 0
    AND q.cue_count = q.spread_count
    AND q.increasing
    AND q.in_range
    AND q.starts_zero
  THEN 'READY'::"ReadingTimingStatus"
  WHEN q.cue_count = 0 THEN 'DRAFT'::"ReadingTimingStatus"
  ELSE 'NEEDS_REVIEW'::"ReadingTimingStatus"
END
FROM cue_quality q
WHERE q."readingId" = r."id";

UPDATE "Book" b
SET "publicationStatus" = 'PUBLISHED'::"BookPublicationStatus"
WHERE EXISTS (SELECT 1 FROM "BookSpread" s WHERE s."bookId" = b."id")
  AND EXISTS (
    SELECT 1 FROM "Reading" r
    WHERE r."bookId" = b."id"
      AND r."deletedAt" IS NULL
      AND r."timingStatus" = 'READY'
  );

UPDATE "PlaybackProgress" pp
SET
  "spreadId" = s."id",
  "layoutRevision" = b."layoutRevision"
FROM "Reading" r
JOIN "Book" b ON b."id" = r."bookId"
JOIN "BookSpread" s ON s."bookId" = b."id"
WHERE pp."readingId" = r."id"
  AND s."index" = CASE
    WHEN b."pageMode" = 'SINGLE_PAGE' THEN pp."pageIndex" / 2
    ELSE pp."pageIndex"
  END;

ALTER TABLE "Book"
  ADD CONSTRAINT "Book_layoutRevision_check" CHECK ("layoutRevision" >= 1),
  ADD CONSTRAINT "Book_contentRevision_check" CHECK ("contentRevision" >= 1);

ALTER TABLE "Page"
  ADD CONSTRAINT "Page_index_check" CHECK ("index" >= 0),
  ADD CONSTRAINT "Page_dimensions_check" CHECK (
    ("width" IS NULL OR "width" > 0) AND ("height" IS NULL OR "height" > 0)
  ),
  ADD CONSTRAINT "Page_byteSize_check" CHECK ("byteSize" IS NULL OR "byteSize" >= 0),
  ADD CONSTRAINT "Page_processingVersion_check" CHECK ("processingVersion" >= 1),
  ADD CONSTRAINT "Page_gutterRatio_check" CHECK (
    "gutterRatio" IS NULL OR ("gutterRatio" > 0 AND "gutterRatio" < 1)
  ),
  ADD CONSTRAINT "Page_content_check" CHECK (
    ("kind" = 'IMAGE' AND "imagePath" IS NOT NULL AND "blankRole" IS NULL)
    OR
    ("kind" = 'BLANK' AND "imagePath" IS NULL AND "blankRole" IS NOT NULL)
  );

ALTER TABLE "Reading"
  ADD CONSTRAINT "Reading_timedLayoutRevision_check" CHECK ("timedLayoutRevision" >= 1);

CREATE UNIQUE INDEX "BookSpread_bookId_index_key" ON "BookSpread"("bookId", "index");
CREATE INDEX "BookSpread_bookId_idx" ON "BookSpread"("bookId");
CREATE UNIQUE INDEX "Page_spreadId_side_key" ON "Page"("spreadId", "side");
CREATE UNIQUE INDEX "Page_bookId_clientImportId_key" ON "Page"("bookId", "clientImportId");
CREATE INDEX "Page_spreadId_idx" ON "Page"("spreadId");
CREATE UNIQUE INDEX "SpreadCue_readingId_spreadId_key" ON "SpreadCue"("readingId", "spreadId");
CREATE INDEX "SpreadCue_readingId_idx" ON "SpreadCue"("readingId");
CREATE INDEX "SpreadCue_spreadId_idx" ON "SpreadCue"("spreadId");
CREATE INDEX "PlaybackProgress_spreadId_idx" ON "PlaybackProgress"("spreadId");

ALTER TABLE "BookSpread" ADD CONSTRAINT "BookSpread_bookId_fkey"
  FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Page" ADD CONSTRAINT "Page_spreadId_fkey"
  FOREIGN KEY ("spreadId") REFERENCES "BookSpread"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SpreadCue" ADD CONSTRAINT "SpreadCue_readingId_fkey"
  FOREIGN KEY ("readingId") REFERENCES "Reading"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SpreadCue" ADD CONSTRAINT "SpreadCue_spreadId_fkey"
  FOREIGN KEY ("spreadId") REFERENCES "BookSpread"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PlaybackProgress" ADD CONSTRAINT "PlaybackProgress_spreadId_fkey"
  FOREIGN KEY ("spreadId") REFERENCES "BookSpread"("id") ON DELETE SET NULL ON UPDATE CASCADE;
