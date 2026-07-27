type DatabaseEnvironment = Record<string, string | undefined>;

const VALID_SSL_MODES = new Set([
  "disable",
  "prefer",
  "require",
  "verify-ca",
  "verify-full",
]);

function requireValue(env: DatabaseEnvironment, key: string): string {
  const value = env[key]?.trim();
  if (!value) {
    throw new Error(`Missing required PostgreSQL environment variable: ${key}`);
  }
  return value;
}

function positiveInteger(value: string | undefined, fallback: number, name: string): number {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return parsed;
}

/** Resolve the direct PostgreSQL URL used by Prisma CLI and the pg driver. */
export function resolveDatabaseUrl(env: DatabaseEnvironment = process.env): string {
  const explicit = env.DATABASE_URL?.trim();
  if (explicit) {
    if (!/^postgres(?:ql)?:\/\//i.test(explicit)) {
      throw new Error("DATABASE_URL must be a PostgreSQL connection URL.");
    }
    return explicit;
  }

  const address = (env.DB_ADRESS || env.DB_ADDRESS)?.trim();
  if (!address) {
    throw new Error("Missing required PostgreSQL environment variable: DB_ADRESS");
  }

  const database = requireValue(env, "DB_NAME");
  const username = requireValue(env, "DB_USERNAME");
  const password = requireValue(env, "DB_PASSWORD");
  const port = positiveInteger(env.DB_PORT, 5432, "DB_PORT");
  const sslMode = env.DB_SSLMODE?.trim() || "disable";
  if (!VALID_SSL_MODES.has(sslMode)) {
    throw new Error(`Unsupported DB_SSLMODE: ${sslMode}`);
  }

  const params = new URLSearchParams({
    schema: env.DB_SCHEMA?.trim() || "public",
    connect_timeout: "5",
    sslmode: sslMode,
  });

  return `postgresql://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${address}:${port}/${encodeURIComponent(database)}?${params}`;
}

export function resolveDatabasePoolOptions(env: DatabaseEnvironment = process.env) {
  return {
    max: positiveInteger(env.DB_POOL_MAX, 10, "DB_POOL_MAX"),
    connectionTimeoutMillis: positiveInteger(
      env.DB_CONNECT_TIMEOUT_MS,
      5_000,
      "DB_CONNECT_TIMEOUT_MS",
    ),
    idleTimeoutMillis: positiveInteger(
      env.DB_IDLE_TIMEOUT_MS,
      30_000,
      "DB_IDLE_TIMEOUT_MS",
    ),
  };
}
