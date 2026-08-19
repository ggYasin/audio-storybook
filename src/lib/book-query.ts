import { notDeleted } from "./db";

/** One canonical graph for every V2 book response. */
export const bookDetailInclude = {
  group: true,
  pages: { orderBy: { index: "asc" as const } },
  spreads: {
    orderBy: { index: "asc" as const },
    include: { pages: { orderBy: { index: "asc" as const } } },
  },
  readings: {
    where: notDeleted,
    orderBy: { createdAt: "asc" as const },
    include: { reader: true },
  },
} as const;

export const readingDetailInclude = {
  reader: true,
  syncPoints: { orderBy: { pageIndex: "asc" as const } },
  spreadCues: {
    include: { spread: { select: { index: true } } },
    orderBy: { spread: { index: "asc" as const } },
  },
  book: {
    include: {
      _count: {
        select: {
          pages: { where: { kind: "IMAGE" as const } },
          spreads: true,
        },
      },
    },
  },
} as const;
