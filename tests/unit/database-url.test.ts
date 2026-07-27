import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  resolveDatabasePoolOptions,
  resolveDatabaseUrl,
} from "../../src/lib/database-url";

describe("PostgreSQL environment configuration", () => {
  it("builds and safely encodes the Runflare component variables", () => {
    const url = resolveDatabaseUrl({
      DB_ADRESS: "postgres.internal",
      DB_NAME: "story book",
      DB_USERNAME: "parent@example.com",
      DB_PASSWORD: "p@ss:/?#[]",
    });

    assert.equal(
      url,
      "postgresql://parent%40example.com:p%40ss%3A%2F%3F%23%5B%5D@postgres.internal:5432/story%20book?schema=public&connect_timeout=5&sslmode=disable",
    );
  });

  it("accepts an explicit PostgreSQL URL and rejects SQLite URLs", () => {
    const postgresUrl = "postgresql://user:pass@db:5432/app";
    assert.equal(resolveDatabaseUrl({ DATABASE_URL: postgresUrl }), postgresUrl);
    assert.throws(
      () => resolveDatabaseUrl({ DATABASE_URL: "file:./data/app.db" }),
      /must be a PostgreSQL/,
    );
  });

  it("supports optional port, schema, and TLS settings", () => {
    const url = resolveDatabaseUrl({
      DB_ADDRESS: "db.example.test",
      DB_NAME: "app",
      DB_USERNAME: "user",
      DB_PASSWORD: "pass",
      DB_PORT: "6543",
      DB_SCHEMA: "storybook",
      DB_SSLMODE: "require",
    });

    assert.match(url, /@db\.example\.test:6543\/app\?/);
    assert.match(url, /schema=storybook/);
    assert.match(url, /sslmode=require/);
  });

  it("fails clearly when required values are missing or invalid", () => {
    assert.throws(() => resolveDatabaseUrl({}), /DB_ADRESS/);
    assert.throws(
      () =>
        resolveDatabaseUrl({
          DB_ADRESS: "db",
          DB_NAME: "app",
          DB_USERNAME: "user",
          DB_PASSWORD: "pass",
          DB_SSLMODE: "sometimes",
        }),
      /Unsupported DB_SSLMODE/,
    );
  });

  it("uses bounded pool defaults and validates overrides", () => {
    assert.deepEqual(resolveDatabasePoolOptions({}), {
      max: 10,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
    });
    assert.deepEqual(
      resolveDatabasePoolOptions({
        DB_POOL_MAX: "4",
        DB_CONNECT_TIMEOUT_MS: "2500",
        DB_IDLE_TIMEOUT_MS: "12000",
      }),
      {
        max: 4,
        connectionTimeoutMillis: 2_500,
        idleTimeoutMillis: 12_000,
      },
    );
    assert.throws(
      () => resolveDatabasePoolOptions({ DB_POOL_MAX: "0" }),
      /positive integer/,
    );
  });
});
