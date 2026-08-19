import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { orderedTransaction, prisma } from "../../src/lib/db";
import { hashPassword, verifyPasswordHash } from "../../src/lib/auth";
import {
  rebuildBookSpreads,
  refreshBookPublicationStatus,
} from "../../src/lib/spreads";
import { isReadyCueTimeline } from "../../src/lib/cues";

after(async () => {
  await prisma.$disconnect();
});

describe("PostgreSQL 18 integration", () => {
  it("runs on PostgreSQL 18 with the expected migration", async () => {
    const version = await prisma.$queryRaw<Array<{ version_num: number }>>`
      SELECT current_setting('server_version_num')::integer AS version_num
    `;
    assert.equal(Math.floor(Number(version[0]?.version_num) / 10_000), 18);

    const migrations = await prisma.$queryRaw<Array<{ migration_name: string }>>`
      SELECT migration_name
      FROM "_prisma_migrations"
      WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
    `;
    assert.deepEqual(
      migrations.map((migration) => migration.migration_name),
      [
        "20260727090000_postgresql_init",
        "20260727093000_add_account_credential",
        "20260819090000_spread_first_books",
      ],
    );
  });

  it("installs PostgreSQL checks and partial indexes", async () => {
    const constraints = await prisma.$queryRaw<Array<{ conname: string }>>`
      SELECT conname
      FROM pg_constraint
      WHERE conname IN (
        'Group_sortOrder_check',
        'Reading_durationSec_check',
        'SyncPoint_timeSec_check',
        'PlaybackProgress_positionSec_check',
        'BookSpread_index_check',
        'Page_content_check',
        'SpreadCue_timeSec_check'
      )
      ORDER BY conname
    `;
    assert.equal(constraints.length, 7);

    const indexes = await prisma.$queryRaw<Array<{ indexname: string; indexdef: string }>>`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN (
          'Group_sortOrder_createdAt_idx',
          'Book_updatedAt_createdAt_idx',
          'PlaybackProgress_updatedAt_idx',
          'Page_bookId_clientImportId_key'
        )
    `;
    assert.equal(indexes.length, 4);
    assert.ok(
      indexes
        .filter((index) => index.indexname !== "Page_bookId_clientImportId_key")
        .every((index) => index.indexdef.includes(" WHERE ")),
    );

    await assert.rejects(
      prisma.group.create({
        data: { name: "invalid-order", sortOrder: -1 },
      }),
    );
  });

  it("preserves orphaned cue suggestions and rejects duplicate import identities", async () => {
    const suffix = Date.now().toString(36);
    const group = await prisma.group.create({ data: { name: `spread-test-${suffix}` } });
    const reader = await prisma.readerProfile.create({ data: { name: `reader-${suffix}` } });
    const book = await prisma.book.create({
      data: { name: `book-${suffix}`, groupId: group.id },
    });
    const spread = await prisma.bookSpread.create({ data: { bookId: book.id, index: 0 } });
    const page = await prisma.page.create({
      data: {
        bookId: book.id,
        spreadId: spread.id,
        index: 0,
        side: "RIGHT",
        kind: "IMAGE",
        imagePath: "pages/integration-fixture.webp",
        clientImportId: "same-device-item",
      },
    });
    await assert.rejects(
      prisma.page.create({
        data: {
          bookId: book.id,
          index: 1,
          side: "LEFT",
          kind: "IMAGE",
          imagePath: "pages/duplicate.webp",
          clientImportId: "same-device-item",
        },
      }),
    );

    const reading = await prisma.reading.create({
      data: {
        bookId: book.id,
        readerId: reader.id,
        audioPath: "audio/integration-fixture.wav",
      },
    });
    const cue = await prisma.spreadCue.create({
      data: {
        readingId: reading.id,
        spreadId: spread.id,
        timeSec: 0,
        spreadIndexSnapshot: 0,
        spreadSignature: page.id,
      },
    });
    await prisma.page.delete({ where: { id: page.id } });
    await prisma.bookSpread.delete({ where: { id: spread.id } });
    assert.equal(
      (await prisma.spreadCue.findUniqueOrThrow({ where: { id: cue.id } })).spreadId,
      null,
    );

    await prisma.group.delete({ where: { id: group.id } });
    await prisma.readerProfile.delete({ where: { id: reader.id } });
  });

  it("persists the single-owner password hash without storing a plaintext password", async () => {
    const password = "a-long-new-owner-password";
    await prisma.accountCredential.upsert({
      where: { id: "owner" },
      create: { id: "owner", passwordHash: hashPassword(password) },
      update: { passwordHash: hashPassword(password) },
    });
    const credential = await prisma.accountCredential.findUniqueOrThrow({ where: { id: "owner" } });
    assert.notEqual(credential.passwordHash, password);
    assert.equal(verifyPasswordHash(password, credential.passwordHash), true);
    await prisma.accountCredential.delete({ where: { id: "owner" } });
  });

  it("serializes concurrent display-order allocation", async () => {
    const prefix = `pg-concurrency-${Date.now()}`;
    try {
      const created = await Promise.all(
        Array.from({ length: 6 }, (_, index) =>
          orderedTransaction("integration-group-display-order", async (tx) => {
            const latest = await tx.group.findFirst({
              where: { deletedAt: null },
              orderBy: { sortOrder: "desc" },
              select: { sortOrder: true },
            });
            return tx.group.create({
              data: {
                name: `${prefix}-${index}`,
                sortOrder: (latest?.sortOrder ?? -1) + 1,
              },
            });
          }),
        ),
      );
      const orders = created.map((group) => group.sortOrder).sort((a, b) => a - b);
      assert.equal(new Set(orders).size, created.length);
      assert.equal(orders.at(-1)! - orders[0], created.length - 1);
    } finally {
      await prisma.group.deleteMany({ where: { name: { startsWith: prefix } } });
    }
  });

  it("keeps concurrent playback upserts on one row", async () => {
    const reading = await prisma.reading.findFirstOrThrow();
    await prisma.playbackProgress.deleteMany({ where: { readingId: reading.id } });

    await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        prisma.playbackProgress.upsert({
          where: { readingId: reading.id },
          create: {
            readingId: reading.id,
            positionSec: index,
            pageIndex: 0,
          },
          update: { positionSec: index },
        }),
      ),
    );

    assert.equal(
      await prisma.playbackProgress.count({ where: { readingId: reading.id } }),
      1,
    );
    await prisma.playbackProgress.deleteMany({ where: { readingId: reading.id } });
  });

  it("remaps playback progress through rebuilt spreads and advances its layout revision", async () => {
    const suffix = Date.now().toString(36);
    const group = await prisma.group.create({ data: { name: `progress-remap-${suffix}` } });
    const reader = await prisma.readerProfile.create({ data: { name: `reader-${suffix}` } });
    try {
      const book = await prisma.book.create({
        data: { name: `book-${suffix}`, groupId: group.id, layoutRevision: 1 },
      });
      const oldSpread = await prisma.bookSpread.create({
        data: { bookId: book.id, index: 0 },
      });
      const pageA = await prisma.page.create({
        data: {
          bookId: book.id,
          spreadId: oldSpread.id,
          index: 0,
          side: "RIGHT",
          imagePath: "pages/progress-a.webp",
        },
      });
      const pageB = await prisma.page.create({
        data: {
          bookId: book.id,
          spreadId: oldSpread.id,
          index: 1,
          side: "LEFT",
          imagePath: "pages/progress-b.webp",
        },
      });
      const alignment = await prisma.page.create({
        data: {
          bookId: book.id,
          index: 2,
          side: "RIGHT",
          kind: "BLANK",
          blankRole: "ALIGNMENT",
        },
      });
      const reading = await prisma.reading.create({
        data: {
          bookId: book.id,
          readerId: reader.id,
          audioPath: "audio/progress-remap.wav",
          timingStatus: "READY",
          timedLayoutRevision: 1,
        },
      });
      await prisma.playbackProgress.create({
        data: {
          readingId: reading.id,
          spreadId: oldSpread.id,
          pageIndex: 0,
          layoutRevision: 1,
        },
      });

      await prisma.$transaction((tx) =>
        rebuildBookSpreads(tx, book.id, {
          order: [pageB.id, alignment.id, pageA.id],
        }),
      );

      const progress = await prisma.playbackProgress.findUniqueOrThrow({
        where: { readingId: reading.id },
        include: { spread: { include: { pages: true } } },
      });
      assert.equal(progress.layoutRevision, 2);
      assert.equal(progress.pageIndex, 1);
      assert.ok(progress.spread?.pages.some((page) => page.id === pageA.id));
    } finally {
      await prisma.group.delete({ where: { id: group.id } });
      await prisma.readerProfile.delete({ where: { id: reader.id } });
    }
  });

  it("withdraws publication when a duration-only edit invalidates the sole READY cue set", async () => {
    const suffix = Date.now().toString(36);
    const group = await prisma.group.create({ data: { name: `duration-status-${suffix}` } });
    const reader = await prisma.readerProfile.create({ data: { name: `reader-${suffix}` } });
    try {
      const book = await prisma.book.create({
        data: {
          name: `book-${suffix}`,
          groupId: group.id,
          layoutRevision: 1,
          publicationStatus: "PUBLISHED",
        },
      });
      const firstSpread = await prisma.bookSpread.create({
        data: { bookId: book.id, index: 0 },
      });
      const secondSpread = await prisma.bookSpread.create({
        data: { bookId: book.id, index: 1 },
      });
      const firstPage = await prisma.page.create({
        data: {
          bookId: book.id,
          spreadId: firstSpread.id,
          index: 0,
          side: "RIGHT",
          imagePath: "pages/duration-a.webp",
        },
      });
      const secondPage = await prisma.page.create({
        data: {
          bookId: book.id,
          spreadId: secondSpread.id,
          index: 1,
          side: "RIGHT",
          imagePath: "pages/duration-b.webp",
        },
      });
      const reading = await prisma.reading.create({
        data: {
          bookId: book.id,
          readerId: reader.id,
          audioPath: "audio/duration-status.wav",
          durationSec: 10,
          timingStatus: "READY",
          timedLayoutRevision: 1,
        },
      });
      await prisma.spreadCue.createMany({
        data: [
          {
            readingId: reading.id,
            spreadId: firstSpread.id,
            timeSec: 0,
            spreadIndexSnapshot: 0,
            spreadSignature: firstPage.id,
          },
          {
            readingId: reading.id,
            spreadId: secondSpread.id,
            timeSec: 8,
            spreadIndexSnapshot: 1,
            spreadSignature: secondPage.id,
          },
        ],
      });

      await prisma.$transaction(async (tx) => {
        const current = await tx.reading.findUniqueOrThrow({
          where: { id: reading.id },
          include: {
            spreadCues: true,
            book: {
              include: {
                spreads: {
                  orderBy: { index: "asc" },
                  include: { pages: { orderBy: { index: "asc" } } },
                },
              },
            },
          },
        });
        const cues = current.spreadCues.flatMap((cue) =>
          cue.spreadId ? [{ spreadId: cue.spreadId, timeSec: cue.timeSec }] : [],
        );
        const ready = isReadyCueTimeline(current.book.spreads, cues, 5);
        assert.equal(ready, false);
        await tx.reading.update({
          where: { id: reading.id },
          data: { durationSec: 5, timingStatus: ready ? "READY" : "DRAFT" },
        });
        await refreshBookPublicationStatus(tx, book.id);
      });

      assert.equal(
        (await prisma.book.findUniqueOrThrow({ where: { id: book.id } })).publicationStatus,
        "DRAFT",
      );
    } finally {
      await prisma.group.delete({ where: { id: group.id } });
      await prisma.readerProfile.delete({ where: { id: reader.id } });
    }
  });
});
