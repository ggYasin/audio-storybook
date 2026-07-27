import pg from "pg";

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  max: 1,
  connectionTimeoutMillis: 5_000,
  idleTimeoutMillis: 1_000,
});

try {
  const result = await pool.query(
    "SELECT current_setting('server_version_num')::integer AS version_num",
  );
  const versionNumber = Number(result.rows[0]?.version_num);
  const majorVersion = Math.floor(versionNumber / 10_000);
  if (majorVersion !== 18) {
    throw new Error(`PostgreSQL 18 is required; server reported major version ${majorVersion}.`);
  }
  console.log("PostgreSQL 18 connection preflight passed.");
} finally {
  await pool.end();
}
