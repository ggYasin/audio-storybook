import type { Prisma, PrismaClient } from "@prisma/client";
import type { SpreadCueInput, SyncPointInput } from "./validation";
import { ApiError } from "./api";
import { assertReadyCueTimeline, spreadSignature } from "./spreads";

type Tx = Prisma.TransactionClient | PrismaClient;

export type CueSpread = {
  id: string;
  index: number;
  pages: Array<{
    id: string;
    index: number;
    side: "RIGHT" | "LEFT" | "FULL";
    kind: "IMAGE" | "BLANK";
  }>;
};

export function deriveSpreadCuesFromLegacy(
  spreads: CueSpread[],
  syncPoints: SyncPointInput[],
): SpreadCueInput[] {
  const imagePages = spreads
    .flatMap((spread) => spread.pages.map((page) => ({ ...page, spreadId: spread.id })))
    .filter((page) => page.kind === "IMAGE")
    .sort((a, b) => a.index - b.index);
  const earliest = new Map<string, number>();
  for (const point of syncPoints) {
    const spreadId = imagePages[point.pageIndex]?.spreadId;
    if (!spreadId) continue;
    const prior = earliest.get(spreadId);
    if (prior === undefined || point.timeSec < prior) earliest.set(spreadId, point.timeSec);
  }
  return spreads
    .slice()
    .sort((a, b) => a.index - b.index)
    .filter((spread) => earliest.has(spread.id))
    .map((spread) => ({ spreadId: spread.id, timeSec: earliest.get(spread.id)! }));
}

export function legacySyncPointsFromCues(
  spreads: CueSpread[],
  cues: SpreadCueInput[],
): SyncPointInput[] {
  const images = spreads
    .flatMap((spread) => spread.pages.map((page) => ({ ...page, spreadId: spread.id })))
    .filter((page) => page.kind === "IMAGE")
    .sort((a, b) => a.index - b.index);
  const firstImageOrdinal = new Map<string, number>();
  images.forEach((page, index) => {
    if (!firstImageOrdinal.has(page.spreadId)) firstImageOrdinal.set(page.spreadId, index);
  });
  return cues
    .map((cue) => {
      const pageIndex = firstImageOrdinal.get(cue.spreadId);
      return pageIndex === undefined ? null : { pageIndex, timeSec: cue.timeSec };
    })
    .filter((point): point is SyncPointInput => point !== null)
    .sort((a, b) => a.pageIndex - b.pageIndex);
}

export function isReadyCueTimeline(
  spreads: CueSpread[],
  cues: SpreadCueInput[],
  durationSec: number,
): boolean {
  try {
    assertReadyCueTimeline(spreads, cues, durationSec);
    return true;
  } catch (error) {
    if (error instanceof ApiError) return false;
    throw error;
  }
}

export async function replaceSpreadCues(
  tx: Tx,
  tenantId: string,
  readingId: string,
  spreads: CueSpread[],
  cues: SpreadCueInput[],
): Promise<void> {
  const byId = new Map(spreads.map((spread) => [spread.id, spread]));
  if (new Set(cues.map((cue) => cue.spreadId)).size !== cues.length) {
    throw new ApiError("برای هر ورق فقط یک زمان می‌توان ثبت کرد.", 422);
  }
  if (cues.some((cue) => !byId.has(cue.spreadId))) {
    throw new ApiError("یکی از زمان‌ها به ورق این کتاب مربوط نیست.", 422);
  }
  await tx.spreadCue.deleteMany({ where: { tenantId, readingId } });
  if (cues.length === 0) return;
  await tx.spreadCue.createMany({
    data: cues.map((cue) => {
      const spread = byId.get(cue.spreadId)!;
      const pageIds = spread.pages
        .slice()
        .sort((a, b) => a.index - b.index)
        .map((page) => page.id);
      return {
        tenantId,
        readingId,
        spreadId: spread.id,
        timeSec: cue.timeSec,
        spreadIndexSnapshot: spread.index,
        spreadSignature: spreadSignature(pageIds),
      };
    }),
  });
}
