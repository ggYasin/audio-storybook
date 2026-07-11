import { PrismaClient } from "@prisma/client";
import path from "node:path";

// Support dynamic persistent storage path defaulting to /storage
const persistentDir =
  process.env.PERSISTENT_STORAGE_PATH ||
  process.env.PERSISTENT_STORAGE ||
  process.env.PERSISTENT_STORAGE_DIR ||
  (process.env.NODE_ENV === "production" ? "/storage" : "");
if (persistentDir && !process.env.DATABASE_URL) {
  process.env.DATABASE_URL = `file:${path.resolve(persistentDir, "app.db")}`;
}

// Reuse a single PrismaClient across hot-reloads in dev to avoid exhausting connections.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

/** Filter helper: only rows that are not soft-deleted. */
export const notDeleted = { deletedAt: null } as const;
