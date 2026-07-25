import { NextRequest } from "next/server";
import { ok, requireAuth, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { prisma } from "@/lib/db";
import { mediaUrl } from "@/lib/media";
import { normalizePlaybackProgress } from "@/lib/progress";
import type { ContinueStoryDTO } from "@/lib/types";
import { playbackProgressSchema } from "@/lib/validation";

const progressInclude = {
  reading: {
    include: {
      reader: true,
      book: {
        include: {
          group: true,
          _count: { select: { pages: true } },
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
    durationSec: reading.durationSec,
    completed: progress.completed,
    updatedAt: progress.updatedAt.toISOString(),
  };
}

function findLatestProgress(readingId?: string) {
  return prisma.playbackProgress.findFirst({
    where: {
      completed: readingId ? undefined : false,
      reading: {
        id: readingId,
        deletedAt: null,
        book: {
          deletedAt: null,
          group: { deletedAt: null },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
    include: progressInclude,
  });
}

// GET /api/progress — latest unfinished story, or one reading's checkpoint for its player.
export async function GET(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const readingId = req.nextUrl.searchParams.get("readingId")?.trim() || undefined;
    return ok(serializeContinueStory(await findLatestProgress(readingId)));
  } catch (err) {
    return handleError(err);
  }
}

// PUT /api/progress — a quiet, idempotent checkpoint from the story player.
export async function PUT(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const input = playbackProgressSchema.parse(await req.json().catch(() => ({})));
    const reading = await prisma.reading.findFirst({
      where: {
        id: input.readingId,
        deletedAt: null,
        book: { deletedAt: null, group: { deletedAt: null } },
      },
      include: { book: { include: { _count: { select: { pages: true } } } } },
    });
    if (!reading) return jsonError(NOT_FOUND, 404);

    const state = normalizePlaybackProgress(
      input,
      reading.durationSec,
      reading.book._count.pages,
    );
    const progress = await prisma.playbackProgress.upsert({
      where: { readingId: reading.id },
      create: { readingId: reading.id, ...state },
      update: state,
    });

    return ok({ saved: true, ...state, updatedAt: progress.updatedAt.toISOString() });
  } catch (err) {
    return handleError(err);
  }
}
