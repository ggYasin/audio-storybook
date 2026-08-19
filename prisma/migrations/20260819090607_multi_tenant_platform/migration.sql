/*
  Warnings:

  - A unique constraint covering the columns `[tenantId,id]` on the table `Book` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,id]` on the table `BookSpread` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,id]` on the table `Group` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,id]` on the table `Page` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,id]` on the table `PlaybackProgress` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,id]` on the table `ReaderProfile` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,id]` on the table `Reading` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,id]` on the table `SpreadCue` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[tenantId,id]` on the table `SyncPoint` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `tenantId` to the `Book` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `BookSpread` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `Group` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `Page` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `PlaybackProgress` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `ReaderProfile` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `Reading` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `SpreadCue` table without a default value. This is not possible if the table is not empty.
  - Added the required column `tenantId` to the `SyncPoint` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "TenantStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "TenantPlan" AS ENUM ('FREE', 'STANDARD', 'PREMIUM', 'ENTERPRISE');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "MembershipRole" AS ENUM ('OWNER', 'ADMIN', 'EDITOR', 'VIEWER');

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "AuditOutcome" AS ENUM ('SUCCESS', 'DENIED', 'FAILED');

-- AlterTable
ALTER TABLE "Book" ADD COLUMN     "tenantId" TEXT;

-- AlterTable
ALTER TABLE "BookSpread" ADD COLUMN     "tenantId" TEXT;

-- AlterTable
ALTER TABLE "Group" ADD COLUMN     "tenantId" TEXT;

-- AlterTable
ALTER TABLE "Page" ADD COLUMN     "tenantId" TEXT;

-- AlterTable
ALTER TABLE "PlaybackProgress" ADD COLUMN     "tenantId" TEXT;

-- AlterTable
ALTER TABLE "ReaderProfile" ADD COLUMN     "tenantId" TEXT;

-- AlterTable
ALTER TABLE "Reading" ADD COLUMN     "tenantId" TEXT;

-- AlterTable
ALTER TABLE "SpreadCue" ADD COLUMN     "tenantId" TEXT;

-- AlterTable
ALTER TABLE "SyncPoint" ADD COLUMN     "tenantId" TEXT;

-- CreateTable
CREATE TABLE "Tenant" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "TenantStatus" NOT NULL DEFAULT 'ACTIVE',
    "plan" "TenantPlan" NOT NULL DEFAULT 'FREE',
    "maxMembers" INTEGER NOT NULL DEFAULT 5,
    "maxBooks" INTEGER NOT NULL DEFAULT 100,
    "maxStorageBytes" BIGINT NOT NULL DEFAULT 1073741824,
    "storageUsedBytes" BIGINT NOT NULL DEFAULT 0,
    "internalNotes" TEXT,
    "suspendedReason" TEXT,
    "suspendedAt" TIMESTAMPTZ(3),
    "archivedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "normalizedUsername" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "isSuperAdmin" BOOLEAN NOT NULL DEFAULT false,
    "sessionVersion" INTEGER NOT NULL DEFAULT 1,
    "lastLoginAt" TIMESTAMPTZ(3),
    "passwordChangedAt" TIMESTAMPTZ(3),
    "deletedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantMembership" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "MembershipRole" NOT NULL DEFAULT 'VIEWER',
    "status" "MembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "joinedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TenantMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "activeTenantId" TEXT,
    "actorUserId" TEXT,
    "sessionVersion" INTEGER NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantInvitation" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "email" TEXT,
    "normalizedEmail" TEXT,
    "invitedUsername" TEXT,
    "invitedDisplayName" TEXT,
    "role" "MembershipRole" NOT NULL DEFAULT 'VIEWER',
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "invitedByUserId" TEXT NOT NULL,
    "acceptedByUserId" TEXT,
    "acceptedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TenantInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PasswordResetToken" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT,
    "actorUserId" TEXT,
    "effectiveUserId" TEXT,
    "action" TEXT NOT NULL,
    "outcome" "AuditOutcome" NOT NULL DEFAULT 'SUCCESS',
    "requestId" TEXT,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT,
    "metadata" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TenantUsageSnapshot" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "capturedDate" DATE NOT NULL,
    "memberCount" INTEGER NOT NULL,
    "bookCount" INTEGER NOT NULL,
    "storageBytes" BIGINT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TenantUsageSnapshot_pkey" PRIMARY KEY ("id")
);

-- Preserve every row from the single-owner release in a deterministic legacy workspace. The
-- compatibility AccountCredential hash is copied, never removed; when it does not exist the
-- sentinel is replaced with a scrypt hash after the first valid environment-bootstrap login.
INSERT INTO "Tenant" (
    "id", "slug", "name", "status", "plan", "maxMembers", "maxBooks",
    "maxStorageBytes", "storageUsedBytes", "createdAt", "updatedAt"
) VALUES (
    'tenant_legacy', 'legacy-family', 'کتابخانهٔ خانوادگی', 'ACTIVE', 'PREMIUM', 10, 1000,
    10737418240,
    0,
    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
);

INSERT INTO "User" (
    "id", "username", "normalizedUsername", "displayName", "passwordHash", "status",
    "isSuperAdmin", "sessionVersion", "createdAt", "updatedAt"
) VALUES (
    'user_legacy_owner', 'parent', 'parent', 'صاحب کتابخانه',
    COALESCE((SELECT "passwordHash" FROM "AccountCredential" WHERE "id" = 'owner'), 'environment:bootstrap'),
    'ACTIVE', true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
);

INSERT INTO "TenantMembership" (
    "id", "tenantId", "userId", "role", "status", "joinedAt", "createdAt", "updatedAt"
) VALUES (
    'membership_legacy_owner', 'tenant_legacy', 'user_legacy_owner', 'OWNER', 'ACTIVE',
    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
);

UPDATE "Group" SET "tenantId" = 'tenant_legacy' WHERE "tenantId" IS NULL;
UPDATE "Book" b SET "tenantId" = g."tenantId" FROM "Group" g
WHERE b."groupId" = g."id" AND b."tenantId" IS NULL;
UPDATE "BookSpread" s SET "tenantId" = b."tenantId" FROM "Book" b
WHERE s."bookId" = b."id" AND s."tenantId" IS NULL;
UPDATE "Page" p SET "tenantId" = b."tenantId" FROM "Book" b
WHERE p."bookId" = b."id" AND p."tenantId" IS NULL;
UPDATE "ReaderProfile" SET "tenantId" = 'tenant_legacy' WHERE "tenantId" IS NULL;
UPDATE "Reading" r SET "tenantId" = b."tenantId" FROM "Book" b
WHERE r."bookId" = b."id" AND r."tenantId" IS NULL;
UPDATE "SpreadCue" c SET "tenantId" = r."tenantId" FROM "Reading" r
WHERE c."readingId" = r."id" AND c."tenantId" IS NULL;
UPDATE "SyncPoint" s SET "tenantId" = r."tenantId" FROM "Reading" r
WHERE s."readingId" = r."id" AND s."tenantId" IS NULL;
UPDATE "PlaybackProgress" p SET "tenantId" = r."tenantId" FROM "Reading" r
WHERE p."readingId" = r."id" AND p."tenantId" IS NULL;

ALTER TABLE "Group" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "Book" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "BookSpread" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "Page" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "ReaderProfile" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "Reading" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "SpreadCue" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "SyncPoint" ALTER COLUMN "tenantId" SET NOT NULL;
ALTER TABLE "PlaybackProgress" ALTER COLUMN "tenantId" SET NOT NULL;

ALTER TABLE "Tenant"
  ADD CONSTRAINT "Tenant_quota_check" CHECK (
    "maxMembers" >= 1 AND "maxBooks" >= 0 AND "maxStorageBytes" >= 0
    AND "storageUsedBytes" >= 0
  );
ALTER TABLE "User" ADD CONSTRAINT "User_sessionVersion_check" CHECK ("sessionVersion" >= 1);
ALTER TABLE "TenantUsageSnapshot" ADD CONSTRAINT "TenantUsageSnapshot_values_check"
  CHECK ("memberCount" >= 0 AND "bookCount" >= 0 AND "storageBytes" >= 0);

-- CreateIndex
CREATE UNIQUE INDEX "Tenant_slug_key" ON "Tenant"("slug");

-- CreateIndex
CREATE INDEX "Tenant_status_createdAt_idx" ON "Tenant"("status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Tenant_plan_createdAt_idx" ON "Tenant"("plan", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "User_normalizedUsername_key" ON "User"("normalizedUsername");

-- CreateIndex
CREATE INDEX "User_status_createdAt_idx" ON "User"("status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "User_isSuperAdmin_status_idx" ON "User"("isSuperAdmin", "status");

-- CreateIndex
CREATE INDEX "TenantMembership_tenantId_status_role_idx" ON "TenantMembership"("tenantId", "status", "role");

-- CreateIndex
CREATE INDEX "TenantMembership_userId_status_idx" ON "TenantMembership"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TenantMembership_tenantId_userId_key" ON "TenantMembership"("tenantId", "userId");

-- CreateIndex
CREATE INDEX "AuthSession_userId_revokedAt_expiresAt_idx" ON "AuthSession"("userId", "revokedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "AuthSession_activeTenantId_revokedAt_idx" ON "AuthSession"("activeTenantId", "revokedAt");

-- CreateIndex
CREATE INDEX "AuthSession_actorUserId_idx" ON "AuthSession"("actorUserId");

-- CreateIndex
CREATE UNIQUE INDEX "TenantInvitation_tokenHash_key" ON "TenantInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "TenantInvitation_tenantId_status_createdAt_idx" ON "TenantInvitation"("tenantId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "TenantInvitation_normalizedEmail_status_idx" ON "TenantInvitation"("normalizedEmail", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key" ON "PasswordResetToken"("tokenHash");

-- CreateIndex
CREATE INDEX "PasswordResetToken_tenantId_userId_createdAt_idx" ON "PasswordResetToken"("tenantId", "userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PasswordResetToken_userId_expiresAt_idx" ON "PasswordResetToken"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "AuditLog_tenantId_createdAt_idx" ON "AuditLog"("tenantId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AuditLog_actorUserId_createdAt_idx" ON "AuditLog"("actorUserId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AuditLog_action_createdAt_idx" ON "AuditLog"("action", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AuditLog_outcome_createdAt_idx" ON "AuditLog"("outcome", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "AuditLog_requestId_idx" ON "AuditLog"("requestId");

-- CreateIndex
CREATE INDEX "AuditLog_targetType_targetId_idx" ON "AuditLog"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "TenantUsageSnapshot_capturedDate_idx" ON "TenantUsageSnapshot"("capturedDate");

-- CreateIndex
CREATE UNIQUE INDEX "TenantUsageSnapshot_tenantId_capturedDate_key" ON "TenantUsageSnapshot"("tenantId", "capturedDate");

-- CreateIndex
CREATE INDEX "Book_tenantId_groupId_idx" ON "Book"("tenantId", "groupId");

-- CreateIndex
CREATE UNIQUE INDEX "Book_tenantId_id_key" ON "Book"("tenantId", "id");

-- CreateIndex
CREATE INDEX "BookSpread_tenantId_bookId_idx" ON "BookSpread"("tenantId", "bookId");

-- CreateIndex
CREATE UNIQUE INDEX "BookSpread_tenantId_id_key" ON "BookSpread"("tenantId", "id");

-- CreateIndex
CREATE INDEX "Group_tenantId_sortOrder_createdAt_idx" ON "Group"("tenantId", "sortOrder", "createdAt") WHERE ("deletedAt" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "Group_tenantId_id_key" ON "Group"("tenantId", "id");

-- CreateIndex
CREATE INDEX "Page_tenantId_bookId_idx" ON "Page"("tenantId", "bookId");

-- CreateIndex
CREATE UNIQUE INDEX "Page_tenantId_id_key" ON "Page"("tenantId", "id");

-- CreateIndex
CREATE INDEX "PlaybackProgress_tenantId_updatedAt_idx" ON "PlaybackProgress"("tenantId", "updatedAt" DESC) WHERE ("completed" = false);

-- CreateIndex
CREATE UNIQUE INDEX "PlaybackProgress_tenantId_id_key" ON "PlaybackProgress"("tenantId", "id");

-- CreateIndex
CREATE INDEX "ReaderProfile_tenantId_sortOrder_createdAt_idx" ON "ReaderProfile"("tenantId", "sortOrder", "createdAt") WHERE ("deletedAt" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "ReaderProfile_tenantId_id_key" ON "ReaderProfile"("tenantId", "id");

-- CreateIndex
CREATE INDEX "Reading_tenantId_bookId_idx" ON "Reading"("tenantId", "bookId");

-- CreateIndex
CREATE UNIQUE INDEX "Reading_tenantId_id_key" ON "Reading"("tenantId", "id");

-- CreateIndex
CREATE INDEX "SpreadCue_tenantId_readingId_idx" ON "SpreadCue"("tenantId", "readingId");

-- CreateIndex
CREATE UNIQUE INDEX "SpreadCue_tenantId_id_key" ON "SpreadCue"("tenantId", "id");

-- CreateIndex
CREATE INDEX "SyncPoint_tenantId_readingId_idx" ON "SyncPoint"("tenantId", "readingId");

-- CreateIndex
CREATE UNIQUE INDEX "SyncPoint_tenantId_id_key" ON "SyncPoint"("tenantId", "id");

-- AddForeignKey
ALTER TABLE "TenantMembership" ADD CONSTRAINT "TenantMembership_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantMembership" ADD CONSTRAINT "TenantMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_activeTenantId_fkey" FOREIGN KEY ("activeTenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantInvitation" ADD CONSTRAINT "TenantInvitation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantInvitation" ADD CONSTRAINT "TenantInvitation_invitedByUserId_fkey" FOREIGN KEY ("invitedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantInvitation" ADD CONSTRAINT "TenantInvitation_acceptedByUserId_fkey" FOREIGN KEY ("acceptedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_effectiveUserId_fkey" FOREIGN KEY ("effectiveUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TenantUsageSnapshot" ADD CONSTRAINT "TenantUsageSnapshot_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Group" ADD CONSTRAINT "Group_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Book" ADD CONSTRAINT "Book_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookSpread" ADD CONSTRAINT "BookSpread_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Page" ADD CONSTRAINT "Page_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReaderProfile" ADD CONSTRAINT "ReaderProfile_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Reading" ADD CONSTRAINT "Reading_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SpreadCue" ADD CONSTRAINT "SpreadCue_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SyncPoint" ADD CONSTRAINT "SyncPoint_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlaybackProgress" ADD CONSTRAINT "PlaybackProgress_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Defense in depth: a globally unique child id is not enough. These tenant-qualified foreign
-- keys make PostgreSQL reject any direct or future code path that attempts a cross-tenant graph.
ALTER TABLE "Book" ADD CONSTRAINT "Book_tenant_group_fkey"
  FOREIGN KEY ("tenantId", "groupId") REFERENCES "Group"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BookSpread" ADD CONSTRAINT "BookSpread_tenant_book_fkey"
  FOREIGN KEY ("tenantId", "bookId") REFERENCES "Book"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Page" ADD CONSTRAINT "Page_tenant_book_fkey"
  FOREIGN KEY ("tenantId", "bookId") REFERENCES "Book"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Page" ADD CONSTRAINT "Page_tenant_spread_fkey"
  FOREIGN KEY ("tenantId", "spreadId") REFERENCES "BookSpread"("tenantId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "Reading" ADD CONSTRAINT "Reading_tenant_book_fkey"
  FOREIGN KEY ("tenantId", "bookId") REFERENCES "Book"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Reading" ADD CONSTRAINT "Reading_tenant_reader_fkey"
  FOREIGN KEY ("tenantId", "readerId") REFERENCES "ReaderProfile"("tenantId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "SpreadCue" ADD CONSTRAINT "SpreadCue_tenant_reading_fkey"
  FOREIGN KEY ("tenantId", "readingId") REFERENCES "Reading"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SpreadCue" ADD CONSTRAINT "SpreadCue_tenant_spread_fkey"
  FOREIGN KEY ("tenantId", "spreadId") REFERENCES "BookSpread"("tenantId", "id") ON DELETE SET NULL ("spreadId") ON UPDATE CASCADE;
ALTER TABLE "SyncPoint" ADD CONSTRAINT "SyncPoint_tenant_reading_fkey"
  FOREIGN KEY ("tenantId", "readingId") REFERENCES "Reading"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlaybackProgress" ADD CONSTRAINT "PlaybackProgress_tenant_reading_fkey"
  FOREIGN KEY ("tenantId", "readingId") REFERENCES "Reading"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlaybackProgress" ADD CONSTRAINT "PlaybackProgress_tenant_spread_fkey"
  FOREIGN KEY ("tenantId", "spreadId") REFERENCES "BookSpread"("tenantId", "id") ON DELETE SET NULL ("spreadId") ON UPDATE CASCADE;
