import { NextRequest } from "next/server";
import { ok, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { prisma } from "@/lib/db";
import { mediaUrl } from "@/lib/media";
import {
  imageOrdinalForSpread,
  normalizeSpreadPlaybackProgress,
  spreadIndexForLegacyImageOrdinal,
} from "@/lib/progress";
import type { ContinueStoryDTO } from "@/lib/types";
import { playbackProgressSchema } from "@/lib/validation";
import { requireTenantAccess } from "@/lib/tenant-api";

const progressInclude = {
  spread: true,
  reading: {
    include: {
      reader: true,
      book: {
        include: {
          group: true,
          _count: {
            select: {
              pages: { where: { kind: "IMAGE" as const } },
              spreads: true,
            },
          },
        },
      },
    },
  },
} as const;

function serializeContinueStory(
  progress: Awaited<ReturnType<typeof findLatestProgress>>,
): ContinueStoryDTO | null {
  if (!progress) return null;
  const { reading } = progress;
  return {
    bookId: reading.book.id,
    readingId: reading.id,
    bookName: reading.book.name,
    coverUrl: mediaUrl(reading.book.coverPath),
    groupId: reading.book.group.id,
    groupName: reading.book.group.name,
    groupTheme: reading.book.group.theme,
    readerName: reading.reader.name,
    readerPhotoUrl: mediaUrl(reading.reader.photoPath),
    positionSec: progress.positionSec,
    pageIndex: progress.pageIndex,
    pageCount: reading.book._count.pages,
    spreadId: progress.spreadId,
    spreadIndex: progress.spread?.index ?? 0,
    spreadCount: reading.book._count.spreads,
    layoutRevision: progress.layoutRevision,
    durationSec: reading.durationSec,
    completed: progress.completed,
    updatedAt: progress.updatedAt.toISOString(),
  };
}

function findLatestProgress(tenantId: string, readingId?: string) {
  return prisma.playbackProgress.findFirst({
    where: {
      tenantId,
      completed: readingId ? undefined : false,
      reading: {
        tenantId,
        id: readingId,
        deletedAt: null,
        // Never surface a stale checkpoint from a narration invalidated by a layout edit.
        timingStatus: "READY",
        book: {
          tenantId,
          deletedAt: null,
          publicationStatus: readingId ? undefined : "PUBLISHED",
          group: { tenantId, deletedAt: null },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
    include: progressInclude,
  });
}

// GET /api/progress — latest unfinished story, or one reading's checkpoint for its player.
export async function GET(req: NextRequest) {
  const access = await requireTenantAccess();
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const readingId = req.nextUrl.searchParams.get("readingId")?.trim() || undefined;
    return ok(serializeContinueStory(await findLatestProgress(tenantId, readingId)));
  } catch (err) {
    return handleError(err);
  }
}

// PUT /api/progress — a quiet, idempotent checkpoint from the story player.
export async function PUT(req: NextRequest) {
  const access = await requireTenantAccess();
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const input = playbackProgressSchema.parse(await req.json().catch(() => ({})));
    const reading = await prisma.reading.findFirst({
      where: {
        id: input.readingId,
        tenantId,
        deletedAt: null,
        timingStatus: "READY",
        book: { tenantId, deletedAt: null, group: { tenantId, deletedAt: null } },
      },
      include: {
        book: {
          include: {
            spreads: { orderBy: { index: "asc" } },
            pages: {
              where: { kind: "IMAGE" },
              orderBy: { index: "asc" },
              select: { spreadId: true },
            },
            _count: {
              select: {
                pages: { where: { kind: "IMAGE" } },
                spreads: true,
              },
            },
          },
        },
      },
    });
    if (!reading) return jsonError(NOT_FOUND, 404);
    if (reading.timedLayoutRevision !== reading.book.layoutRevision) {
      return jsonError("زمان‌بندی این خوانش با چیدمان فعلی هماهنگ نیست.", 409);
    }

    if (
      input.layoutRevision !== undefined &&
      input.layoutRevision !== reading.book.layoutRevision
    ) {
      return jsonError("چیدمان کتاب تغییر کرده است؛ کتاب را دوباره باز کنید.", 409);
    }
    const requestedSpreadIndex = input.spreadId
      ? reading.book.spreads.findIndex((spread) => spread.id === input.spreadId)
      : input.spreadIndex ??
        spreadIndexForLegacyImageOrdinal(
          input.pageIndex ?? 0,
          reading.book.pageMode,
          reading.book.pages,
          reading.book.spreads,
        );
    if (input.spreadId && requestedSpreadIndex < 0) {
      return jsonError("ورق انتخاب‌شده به این کتاب مربوط نیست.", 422);
    }
    const state = normalizeSpreadPlaybackProgress(
      { ...input, spreadIndex: requestedSpreadIndex },
      reading.durationSec,
      reading.book._count.spreads,
    );
    const spread = reading.book.spreads[state.spreadIndex] ?? null;
    const pageIndex = imageOrdinalForSpread(
      spread?.id,
      state.spreadIndex,
      reading.book.pageMode,
      reading.book.pages,
    );
    const progress = await prisma.playbackProgress.upsert({
      where: { readingId: reading.id, tenantId },
      create: {
        tenantId,
        readingId: reading.id,
        positionSec: state.positionSec,
        pageIndex,
        spreadId: spread?.id,
        layoutRevision: reading.book.layoutRevision,
        completed: state.completed,
      },
      update: {
        positionSec: state.positionSec,
        pageIndex,
        spreadId: spread?.id,
        layoutRevision: reading.book.layoutRevision,
        completed: state.completed,
      },
    });

    return ok({
      saved: true,
      ...state,
      pageIndex,
      spreadId: spread?.id ?? null,
      layoutRevision: reading.book.layoutRevision,
      updatedAt: progress.updatedAt.toISOString(),
    });
  } catch (err) {
    return handleError(err);
  }
}
