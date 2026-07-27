import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { orderedTransaction, prisma } from "../../src/lib/db";
import { hashPassword, verifyPasswordHash } from "../../src/lib/auth";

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
      ["20260727090000_postgresql_init", "20260727093000_add_account_credential"],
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
        'PlaybackProgress_positionSec_check'
      )
      ORDER BY conname
    `;
    assert.equal(constraints.length, 4);

    const indexes = await prisma.$queryRaw<Array<{ indexname: string; indexdef: string }>>`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
        AND indexname IN (
          'Group_sortOrder_createdAt_idx',
          'Book_updatedAt_createdAt_idx',
          'PlaybackProgress_updatedAt_idx'
        )
    `;
    assert.equal(indexes.length, 3);
    assert.ok(indexes.every((index) => index.indexdef.includes(" WHERE ")));

    await assert.rejects(
      prisma.group.create({
        data: { name: "invalid-order", sortOrder: -1 },
      }),
    );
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
});
