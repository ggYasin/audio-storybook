const value = (name) => process.env[name]?.trim();

const explicit = value("DATABASE_URL");
if (explicit) {
  if (!/^postgres(?:ql)?:\/\//i.test(explicit)) {
    throw new Error("DATABASE_URL must be a PostgreSQL connection URL.");
  }
  process.stdout.write(explicit);
  process.exit(0);
}

const address = value("DB_ADRESS") || value("DB_ADDRESS");
const database = value("DB_NAME");
const username = value("DB_USERNAME");
const password = value("DB_PASSWORD");
const missing = [
  !address && "DB_ADRESS",
  !database && "DB_NAME",
  !username && "DB_USERNAME",
  !password && "DB_PASSWORD",
].filter(Boolean);

if (missing.length > 0) {
  throw new Error(`Missing required PostgreSQL environment variables: ${missing.join(", ")}`);
}

const port = value("DB_PORT") || "5432";
if (!/^[1-9]\d*$/.test(port) || Number(port) > 65535) {
  throw new Error("DB_PORT must be a valid TCP port.");
}

const sslMode = value("DB_SSLMODE") || "disable";
if (!["disable", "prefer", "require", "verify-ca", "verify-full"].includes(sslMode)) {
  throw new Error(`Unsupported DB_SSLMODE: ${sslMode}`);
}

const params = new URLSearchParams({
  schema: value("DB_SCHEMA") || "public",
  connect_timeout: "5",
  sslmode: sslMode,
});

process.stdout.write(
  `postgresql://${encodeURIComponent(username)}:${encodeURIComponent(password)}` +
    `@${address}:${port}/${encodeURIComponent(database)}?${params}`,
);
