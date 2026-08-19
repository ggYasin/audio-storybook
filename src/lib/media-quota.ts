import { serializableTransaction } from "./db";
import { deleteMedia, tenantMediaByteSize } from "./media";
import { releaseTenantStorage } from "./tenancy";

export async function tenantMediaPathsByteSize(
  tenantId: string,
  paths: Iterable<string | null | undefined>,
): Promise<number> {
  const unique = [...new Set([...paths].filter((item): item is string => Boolean(item)))];
  const sizes = await Promise.all(unique.map((item) => tenantMediaByteSize(tenantId, item)));
  return sizes.reduce((sum, size) => sum + size, 0);
}

/**
 * Delete media that was already charged to a tenant, then release only bytes actually removed.
 * Staged files that never committed must use deleteMedia directly because no quota was reserved.
 */
export async function deleteAccountedTenantMedia(
  tenantId: string,
  paths: Iterable<string | null | undefined>,
): Promise<number> {
  const unique = [...new Set([...paths].filter((item): item is string => Boolean(item)))];
  const removed = await Promise.all(unique.map((item) => deleteMedia(tenantId, item)));
  const removedBytes = removed.reduce((sum, size) => sum + size, 0);
  if (removedBytes > 0) {
    await serializableTransaction((tx) => releaseTenantStorage(tx, tenantId, removedBytes));
  }
  return removedBytes;
}
