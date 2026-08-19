import { prisma } from "./db";
import { LEGACY_TENANT_ID } from "./media";

/**
 * Prove ownership of a pre-tenancy media path from live database references. This compatibility
 * query is deliberately unavailable to every non-legacy tenant and does not trust directory
 * membership alone. New tenant-prefixed objects do not need this database lookup.
 */
export async function isOwnedLegacyMediaPath(
  tenantId: string,
  relPath: string,
): Promise<boolean> {
  if (tenantId !== LEGACY_TENANT_ID || !relPath || relPath.startsWith("tenants/")) return false;
  const [kind] = relPath.replace(/\\/g, "/").split("/");
  if (["pages", "page-originals", "page-thumbnails"].includes(kind)) {
    return Boolean(
      await prisma.page.findFirst({
        where: {
          tenantId,
          OR: [
            { imagePath: relPath },
            { originalImagePath: relPath },
            { thumbnailPath: relPath },
          ],
          book: { tenantId, deletedAt: null, group: { tenantId, deletedAt: null } },
        },
        select: { id: true },
      }),
    );
  }
  if (kind === "audio") {
    return Boolean(
      await prisma.reading.findFirst({
        where: {
          tenantId,
          deletedAt: null,
          audioPath: relPath,
          book: { tenantId, deletedAt: null, group: { tenantId, deletedAt: null } },
        },
        select: { id: true },
      }),
    );
  }
  if (kind === "avatars") {
    return Boolean(
      await prisma.readerProfile.findFirst({
        where: { tenantId, deletedAt: null, photoPath: relPath },
        select: { id: true },
      }),
    );
  }
  if (kind === "covers") {
    const [group, book] = await Promise.all([
      prisma.group.findFirst({
        where: { tenantId, deletedAt: null, artPath: relPath },
        select: { id: true },
      }),
      prisma.book.findFirst({
        where: {
          tenantId,
          deletedAt: null,
          coverPath: relPath,
          group: { tenantId, deletedAt: null },
        },
        select: { id: true },
      }),
    ]);
    return Boolean(group || book);
  }
  return false;
}
