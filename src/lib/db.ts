import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { resolveDatabasePoolOptions, resolveDatabaseUrl } from "./database-url";

function createPrismaClient(): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: resolveDatabaseUrl(),
    ...resolveDatabasePoolOptions(),
  });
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
 * Prevents opening PostgreSQL connections during build-time page trace collection.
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

const MAX_TRANSACTION_RETRIES = 4;

function isRetryableTransactionError(error: unknown): boolean {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2034"
  ) {
    return true;
  }
  const cause = (error as { cause?: { kind?: string; originalCode?: string } })?.cause;
  return cause?.kind === "TransactionWriteConflict" || cause?.originalCode === "40001";
}

/** Run a short PostgreSQL serializable transaction and retry write conflicts. */
export async function serializableTransaction<T>(
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 0; attempt < MAX_TRANSACTION_RETRIES; attempt += 1) {
    try {
      return await getPrismaClient().$transaction(operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5_000,
        timeout: 10_000,
      });
    } catch (error) {
      if (!isRetryableTransactionError(error) || attempt === MAX_TRANSACTION_RETRIES - 1) {
        throw error;
      }
      const delayMs = 25 * 2 ** attempt + Math.floor(Math.random() * 25);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw new Error("Serializable transaction retry limit reached.");
}

/**
 * Serialize a short ordering/allocation transaction by logical resource.
 * PostgreSQL advisory locks avoid max+1 races without locking unrelated resources.
 */
export async function orderedTransaction<T>(
  resource: string,
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return getPrismaClient().$transaction(
    async (tx) => {
      await tx.$queryRaw`
        SELECT pg_advisory_xact_lock(hashtextextended(${resource}, 0))::text AS locked
      `;
      return operation(tx);
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      maxWait: 5_000,
      timeout: 10_000,
    },
  );
}

/** Filter helper: only rows that are not soft-deleted. */
export const notDeleted = { deletedAt: null } as const;
