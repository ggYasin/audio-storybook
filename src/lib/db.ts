import { PrismaClient } from "@prisma/client";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import Database from "better-sqlite3";
import path from "node:path";
import fs from "node:fs";

function getDatabasePath(): string {
  const envUrl = process.env.DATABASE_URL;
  if (envUrl && envUrl.startsWith("file:")) {
    return envUrl.replace(/^file:/, "");
  }
  const persistentDir =
    process.env.PERSISTENT_STORAGE_PATH ||
    process.env.PERSISTENT_STORAGE ||
    process.env.PERSISTENT_STORAGE_DIR ||
    (process.env.NODE_ENV === "production" ? "/storage" : "");
  if (persistentDir) {
    return path.resolve(persistentDir, "app.db");
  }
  return path.resolve(process.cwd(), "data/app.db");
}

function createPrismaClient(): PrismaClient {
  const dbPath = getDatabasePath();
  try {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  } catch {}
  const adapter = new PrismaBetterSqlite3({ url: dbPath });
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function getPrismaClient(): PrismaClient {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = createPrismaClient();
  }
  return globalForPrisma.prisma;
}

/**
 * Lazy Prisma client proxy.
 * Prevents initializing better-sqlite3 native C++ addon during build-time page trace collection.
 */
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const instance = getPrismaClient();
    const value = Reflect.get(instance, prop, receiver);
    if (typeof value === "function") {
      return value.bind(instance);
    }
    return value;
  },
});

/** Filter helper: only rows that are not soft-deleted. */
export const notDeleted = { deletedAt: null } as const;
