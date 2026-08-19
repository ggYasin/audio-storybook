import { createHash, randomUUID } from "node:crypto";
import type { BookPageMode, Prisma, PrismaClient } from "@prisma/client";
import { ApiError } from "./api";
import { remapBookSyncPoints } from "./pageedit";

type Tx = Prisma.TransactionClient | PrismaClient;

type LayoutItem = {
  id: string;
  kind: "IMAGE" | "BLANK";
  blankRole: "ALIGNMENT" | "PADDING" | null;
};

export type CompiledSpread = {
  items: Array<{ id: string; side: "RIGHT" | "LEFT" | "FULL" }>;
};

export type ProgressSpreadCandidate = {
  id: string;
  index: number;
  pageIds: readonly string[];
  imageOrdinals: readonly number[];
};

/**
 * Preserve a checkpoint through a structural edit. Stable spread identity wins; if the spread
 * was rebuilt, a photographed page that survived wins; only then do we use the nearest index.
 */
export function remapPlaybackProgressLocation(
  previous: {
    spreadId: string | null;
    spreadIndex: number;
    pageIds: readonly string[];
  },
  nextSpreads: readonly ProgressSpreadCandidate[],
): { spreadId: string | null; spreadIndex: number; pageIndex: number } {
  const ordered = nextSpreads.slice().sort((a, b) => a.index - b.index);
  if (ordered.length === 0) return { spreadId: null, spreadIndex: 0, pageIndex: 0 };

  let target = previous.spreadId
    ? ordered.find((spread) => spread.id === previous.spreadId)
    : undefined;
  if (!target) {
    const spreadByPage = new Map(
      ordered.flatMap((spread) => spread.pageIds.map((pageId) => [pageId, spread] as const)),
    );
    for (const pageId of previous.pageIds) {
      target = spreadByPage.get(pageId);
      if (target) break;
    }
  }
  if (!target) {
    target = ordered.reduce((nearest, candidate) =>
      Math.abs(candidate.index - previous.spreadIndex) <
      Math.abs(nearest.index - previous.spreadIndex)
        ? candidate
        : nearest,
    );
  }

  return {
    spreadId: target.id,
    spreadIndex: target.index,
    pageIndex: target.imageOrdinals[0] ?? 0,
  };
}

/** Framework-free canonicalizer used by API writes, migration expectations, and unit tests. */
export function compileSpreadLayout(
  mode: BookPageMode,
  input: LayoutItem[],
  paddingId = "__automatic_padding__",
): CompiledSpread[] {
  const items = input.filter((item) => item.blankRole !== "PADDING");
  if (mode === "DOUBLE_SPREAD") {
    if (items.some((item) => item.kind !== "IMAGE")) {
      throw new ApiError("در حالت عکسِ دوصفحه‌ای نمی‌توان صفحهٔ خالی افزود.", 422);
    }
    return items.map((item) => ({ items: [{ id: item.id, side: "FULL" }] }));
  }

  const normalized = items.slice();
  if (normalized.length % 2 === 1) {
    normalized.push({ id: paddingId, kind: "BLANK", blankRole: "PADDING" });
  }

  const spreads: CompiledSpread[] = [];
  for (let index = 0; index < normalized.length; index += 2) {
    const right = normalized[index];
    const left = normalized[index + 1];
    if (right.kind === "BLANK" && left.kind === "BLANK") {
      throw new ApiError("دو صفحهٔ خالی نمی‌توانند یک ورق کامل بسازند.", 422);
    }
    spreads.push({
      items: [
        { id: right.id, side: "RIGHT" },
        { id: left.id, side: "LEFT" },
      ],
    });
  }
  return spreads;
}

export function assertExactLayoutOrder(currentIds: string[], requestedIds: string[]): void {
  const current = new Set(currentIds);
  const requested = new Set(requestedIds);
  if (
    currentIds.length !== requestedIds.length ||
    requested.size !== requestedIds.length ||
    current.size !== currentIds.length ||
    currentIds.some((id) => !requested.has(id))
  ) {
    throw new ApiError("چیدمان باید همهٔ صفحه‌ها را دقیقاً یک بار دربر بگیرد.", 422);
  }
}

export function spreadSignature(pageIds: string[]): string {
  return createHash("sha256").update(pageIds.join("\u001f")).digest("hex");
}

export function assertReadyCueTimeline(
  spreads: Array<{ id: string; index: number }>,
  cues: Array<{ spreadId: string; timeSec: number }>,
  durationSec: number,
): void {
  const orderedSpreads = spreads.slice().sort((a, b) => a.index - b.index);
  const cueBySpread = new Map(cues.map((cue) => [cue.spreadId, cue.timeSec]));
  if (cueBySpread.size !== cues.length || cues.length !== orderedSpreads.length) {
    throw new ApiError("برای هر ورق باید دقیقاً یک زمان ثبت شود.", 422);
  }
  if (orderedSpreads.some((spread) => !cueBySpread.has(spread.id))) {
    throw new ApiError("زمان‌بندی با چیدمان فعلی کتاب هماهنگ نیست.", 422);
  }
  let previous = -1;
  for (const [index, spread] of orderedSpreads.entries()) {
    const time = cueBySpread.get(spread.id)!;
    if (!Number.isFinite(time) || time < 0 || time > durationSec + 0.01) {
      throw new ApiError("زمان ورق خارج از محدودهٔ فایل صوتی است.", 422);
    }
    if (index === 0 && Math.abs(time) > 0.01) {
      throw new ApiError("زمان ورق نخست باید صفر باشد.", 422);
    }
    if (time <= previous) {
      throw new ApiError("زمان ورق‌ها باید به‌ترتیب و بدون تکرار باشد.", 422);
    }
    previous = time;
  }
}

/**
 * Canonically rebuild a book after an append, delete, blank insertion, or reorder.
 * The caller must hold the per-book advisory lock. Exact unchanged spread compositions reuse
 * their stable IDs; changed spreads are replaced while unmatched cues remain as suggestions.
 */
export async function rebuildBookSpreads(
  tx: Tx,
  tenantId: string,
  bookId: string,
  options: { order?: string[]; structural?: boolean } = {},
): Promise<{ layoutRevision: number; contentRevision: number }> {
  const book = await tx.book.findFirstOrThrow({ where: { id: bookId, tenantId } });
  const structural = options.structural ?? true;
  const nextLayoutRevision = book.layoutRevision + (structural ? 1 : 0);
  const existingPages = await tx.page.findMany({
    where: { tenantId, bookId },
    orderBy: { index: "asc" },
  });
  const editable = existingPages.filter((page) => page.blankRole !== "PADDING");

  if (options.order) assertExactLayoutOrder(editable.map((page) => page.id), options.order);
  const byId = new Map(editable.map((page) => [page.id, page]));
  const ordered = (options.order ?? editable.map((page) => page.id)).map((id) => byId.get(id)!);

  // Keep legacy page-index timestamps attached to captured images, not to blank slots.
  const oldImageOrdinal = new Map(
    existingPages
      .filter((page) => page.kind === "IMAGE")
      .map((page, index) => [page.id, index]),
  );

  await tx.page.deleteMany({ where: { tenantId, bookId, blankRole: "PADDING" } });
  const parkingOffset =
    Math.max(-1, ...existingPages.map((page) => page.index)) + editable.length + 10;
  for (const [index, page] of editable.entries()) {
    await tx.page.update({
      where: { id: page.id, tenantId },
      data: { index: parkingOffset + index },
    });
  }

  let padding: (typeof editable)[number] | null = null;
  if (book.pageMode === "SINGLE_PAGE" && ordered.length % 2 === 1) {
    padding = await tx.page.create({
      data: {
        id: `pad_${randomUUID().replaceAll("-", "")}`,
        tenantId,
        bookId,
        index: parkingOffset + editable.length + 1,
        kind: "BLANK",
        blankRole: "PADDING",
        imagePath: null,
        side: "LEFT",
      },
    });
  }

  const materialized = padding ? [...ordered, padding] : ordered;
  const compiled = compileSpreadLayout(book.pageMode, materialized, padding?.id);
  const existingSpreads = await tx.bookSpread.findMany({
    where: { tenantId, bookId },
    include: { pages: { orderBy: { index: "asc" } } },
  });
  const playbackProgress = await tx.playbackProgress.findMany({
    where: { tenantId, reading: { tenantId, bookId } },
    select: { id: true, spreadId: true, pageIndex: true },
  });
  const previousSpreadById = new Map(
    existingSpreads.map((spread) => [
      spread.id,
      {
        id: spread.id,
        index: spread.index,
        // Prefer photographed pages when a former pair is split across two new spreads.
        pageIds: [
          ...spread.pages.filter((page) => page.kind === "IMAGE").map((page) => page.id),
          ...spread.pages.filter((page) => page.kind !== "IMAGE").map((page) => page.id),
        ],
      },
    ]),
  );
  const previousImagePages = existingPages.filter((page) => page.kind === "IMAGE");
  const progressSnapshots = playbackProgress.map((progress) => {
    const safeImageOrdinal = Math.max(
      0,
      Math.min(progress.pageIndex, Math.max(0, previousImagePages.length - 1)),
    );
    const inferredSpreadId = previousImagePages[safeImageOrdinal]?.spreadId ?? null;
    const previousSpread = previousSpreadById.get(progress.spreadId ?? inferredSpreadId ?? "");
    return {
      id: progress.id,
      spreadId: previousSpread?.id ?? progress.spreadId ?? inferredSpreadId,
      spreadIndex:
        previousSpread?.index ??
        (book.pageMode === "SINGLE_PAGE"
          ? Math.floor(Math.max(0, progress.pageIndex) / 2)
          : Math.max(0, progress.pageIndex)),
      pageIds: previousSpread?.pageIds ?? [],
    };
  });
  const reusable = new Map(
    existingSpreads.map((spread) => [
      spreadSignature(
        spread.pages
          .slice()
          .sort((a, b) => sideRank(a.side) - sideRank(b.side))
          .map((page) => page.id),
      ),
      spread,
    ]),
  );

  for (const [index, spread] of existingSpreads.entries()) {
    await tx.bookSpread.update({
      where: { id: spread.id, tenantId },
      data: { index: existingSpreads.length + compiled.length + index + 10 },
    });
  }

  const keptSpreadIds = new Set<string>();
  const imageOrdinalByPageId = new Map(
    materialized
      .filter((page) => page.kind === "IMAGE")
      .map((page, imageOrdinal) => [page.id, imageOrdinal]),
  );
  const nextProgressSpreads: ProgressSpreadCandidate[] = [];
  let pageIndex = 0;
  for (const [spreadIndex, desired] of compiled.entries()) {
    const signature = spreadSignature(desired.items.map((item) => item.id));
    const reuse = reusable.get(signature);
    const spread = reuse
      ? await tx.bookSpread.update({
          where: { id: reuse.id, tenantId },
          data: { index: spreadIndex },
        })
      : await tx.bookSpread.create({ data: { tenantId, bookId, index: spreadIndex } });
    keptSpreadIds.add(spread.id);
    nextProgressSpreads.push({
      id: spread.id,
      index: spreadIndex,
      pageIds: desired.items.map((item) => item.id),
      imageOrdinals: desired.items.flatMap((item) => {
        const ordinal = imageOrdinalByPageId.get(item.id);
        return ordinal === undefined ? [] : [ordinal];
      }),
    });

    for (const item of desired.items) {
      await tx.page.update({
        where: { id: item.id, tenantId },
        data: { spreadId: spread.id, side: item.side, index: pageIndex++ },
      });
    }
  }

  // Move checkpoints before obsolete spreads are deleted so ON DELETE SET NULL never loses the
  // old location. Every checkpoint receives the new layout revision and IMAGE-only page ordinal.
  for (const progress of progressSnapshots) {
    const location = remapPlaybackProgressLocation(progress, nextProgressSpreads);
    await tx.playbackProgress.update({
      where: { id: progress.id, tenantId },
      data: {
        spreadId: location.spreadId,
        pageIndex: location.pageIndex,
        layoutRevision: nextLayoutRevision,
      },
    });
  }

  const obsolete = existingSpreads.filter((spread) => !keptSpreadIds.has(spread.id));
  if (obsolete.length > 0) {
    await tx.bookSpread.deleteMany({
      where: { tenantId, id: { in: obsolete.map((spread) => spread.id) } },
    });
  }

  const newImageOrdinalByOldOrdinal = new Map<number, number>();
  materialized
    .filter((page) => page.kind === "IMAGE")
    .forEach((page, newOrdinal) => {
      const oldOrdinal = oldImageOrdinal.get(page.id);
      if (oldOrdinal !== undefined) newImageOrdinalByOldOrdinal.set(oldOrdinal, newOrdinal);
    });
  await remapBookSyncPoints(tx, tenantId, bookId, (oldIndex) =>
    newImageOrdinalByOldOrdinal.get(oldIndex) ?? null,
  );

  if (!structural) {
    return { layoutRevision: book.layoutRevision, contentRevision: book.contentRevision };
  }

  const updated = await tx.book.update({
    where: { id: bookId, tenantId },
    data: {
      layoutRevision: { increment: 1 },
      contentRevision: { increment: 1 },
      publicationStatus: "DRAFT",
      readings: {
        updateMany: {
          where: { timingStatus: "READY" },
          data: { timingStatus: "NEEDS_REVIEW" },
        },
      },
    },
    select: { layoutRevision: true, contentRevision: true },
  });
  return updated;
}

function sideRank(side: "RIGHT" | "LEFT" | "FULL"): number {
  return side === "RIGHT" ? 0 : side === "LEFT" ? 1 : 2;
}

export async function refreshBookPublicationStatus(
  tx: Tx,
  tenantId: string,
  bookId: string,
): Promise<void> {
  const book = await tx.book.findFirstOrThrow({
    where: { id: bookId, tenantId },
    include: {
      _count: { select: { spreads: true } },
      readings: {
        where: { deletedAt: null, timingStatus: "READY" },
        select: { timedLayoutRevision: true },
      },
    },
  });
  const publishable =
    book._count.spreads > 0 &&
    book.readings.some((reading) => reading.timedLayoutRevision === book.layoutRevision);
  await tx.book.update({
    where: { id: bookId, tenantId },
    data: { publicationStatus: publishable ? "PUBLISHED" : "DRAFT" },
  });
}
