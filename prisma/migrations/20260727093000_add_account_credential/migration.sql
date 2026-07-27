-- A singleton, database-backed credential lets the owner change the app password without
-- exposing it in the client or requiring an environment-variable redeploy.
CREATE TABLE "AccountCredential" (
    "id" TEXT NOT NULL DEFAULT 'owner',
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AccountCredential_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AccountCredential_singleton_check" CHECK ("id" = 'owner')
);
