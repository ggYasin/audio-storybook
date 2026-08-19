import { createHash, randomBytes } from "node:crypto";
import type {
  AuditOutcome,
  MembershipRole,
  MembershipStatus,
  Prisma,
  Tenant,
  TenantMembership,
  UserStatus,
} from "@prisma/client";
import { prisma } from "./db";
import type { SessionContext } from "./auth";

export type TenantQuotaCode = "STORAGE_QUOTA" | "BOOK_QUOTA" | "MEMBER_QUOTA";

export class TenantOperationError extends Error {
  constructor(
    readonly safeMessage: string,
    readonly status = 409,
    readonly code?: string,
  ) {
    super(safeMessage);
    this.name = "TenantOperationError";
  }
}

export class TenantQuotaError extends TenantOperationError {
  constructor(
    readonly quotaCode: TenantQuotaCode,
    message: string,
  ) {
    super(message, 409, quotaCode);
    this.name = "TenantQuotaError";
  }
}

export function normalizeTenantSlug(value: string): string {
  return value
    .normalize("NFKC")
    .trim()
    .toLocaleLowerCase("en-US")
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function normalizeEmail(value: string | null | undefined): string | null {
  const normalized = value?.normalize("NFKC").trim().toLocaleLowerCase("en-US") || "";
  return normalized || null;
}

export function createOpaqueToken(bytes = 32): { token: string; tokenHash: string } {
  const token = randomBytes(bytes).toString("base64url");
  return { token, tokenHash: hashOpaqueToken(token) };
}

export function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

type QuotaTx = Pick<
  Prisma.TransactionClient,
  "$queryRaw" | "tenant" | "book" | "tenantMembership" | "tenantInvitation"
>;

async function lockQuota(tx: QuotaTx, tenantId: string, kind: string): Promise<void> {
  await tx.$queryRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${`tenant-quota:${kind}:${tenantId}`}, 0))::text
  `;
}

export async function assertTenantBookCapacity(
  tx: QuotaTx,
  tenantId: string,
  increment = 1,
): Promise<void> {
  if (!Number.isSafeInteger(increment) || increment < 0) {
    throw new TenantOperationError("مقدار سهمیه نامعتبر است.", 422, "INVALID_QUOTA_DELTA");
  }
  await lockQuota(tx, tenantId, "books");
  const [tenant, used] = await Promise.all([
    tx.tenant.findUnique({ where: { id: tenantId } }),
    tx.book.count({ where: { tenantId, deletedAt: null } }),
  ]);
  if (!tenant || tenant.status !== "ACTIVE") {
    throw new TenantOperationError("این فضای کاری فعال نیست.", 423, "TENANT_INACTIVE");
  }
  if (used + increment > tenant.maxBooks) {
    throw new TenantQuotaError("BOOK_QUOTA", "سهمیهٔ تعداد کتاب‌های این فضا تکمیل شده است.");
  }
}

export async function assertTenantMemberCapacity(
  tx: QuotaTx,
  tenantId: string,
  increment = 1,
): Promise<void> {
  if (!Number.isSafeInteger(increment) || increment < 0) {
    throw new TenantOperationError("مقدار سهمیه نامعتبر است.", 422, "INVALID_QUOTA_DELTA");
  }
  await lockQuota(tx, tenantId, "members");
  const [tenant, used] = await Promise.all([
    tx.tenant.findUnique({ where: { id: tenantId } }),
    tx.tenantMembership.count({ where: { tenantId, status: "ACTIVE" } }),
  ]);
  if (!tenant || tenant.status !== "ACTIVE") {
    throw new TenantOperationError("این فضای کاری فعال نیست.", 423, "TENANT_INACTIVE");
  }
  if (used + increment > tenant.maxMembers) {
    throw new TenantQuotaError("MEMBER_QUOTA", "سهمیهٔ اعضای این فضا تکمیل شده است.");
  }
}

/** Pending, unexpired invitations reserve a seat so every issued link remains usable. */
export async function assertTenantInvitationCapacity(
  tx: QuotaTx,
  tenantId: string,
  increment = 1,
  excludingInvitationId?: string,
): Promise<void> {
  if (!Number.isSafeInteger(increment) || increment < 0) {
    throw new TenantOperationError("مقدار سهمیه نامعتبر است.", 422, "INVALID_QUOTA_DELTA");
  }
  await lockQuota(tx, tenantId, "members");
  const now = new Date();
  const [tenant, activeMembers, pendingInvitations] = await Promise.all([
    tx.tenant.findUnique({ where: { id: tenantId } }),
    tx.tenantMembership.count({ where: { tenantId, status: "ACTIVE" } }),
    tx.tenantInvitation.count({
      where: {
        tenantId,
        status: "PENDING",
        expiresAt: { gt: now },
        ...(excludingInvitationId ? { id: { not: excludingInvitationId } } : {}),
      },
    }),
  ]);
  if (!tenant || tenant.status !== "ACTIVE") {
    throw new TenantOperationError("این فضای کاری فعال نیست.", 423, "TENANT_INACTIVE");
  }
  if (activeMembers + pendingInvitations + increment > tenant.maxMembers) {
    throw new TenantQuotaError("MEMBER_QUOTA", "سهمیهٔ اعضا و دعوت‌های فعال تکمیل شده است.");
  }
}

/** Atomically reserve or release bytes. A negative delta never lets the counter fall below zero. */
export async function reserveTenantStorage(
  tx: QuotaTx,
  tenantId: string,
  deltaBytes: bigint | number,
): Promise<{ storageUsedBytes: bigint; maxStorageBytes: bigint }> {
  const delta = typeof deltaBytes === "bigint" ? deltaBytes : BigInt(deltaBytes);
  const rows =
    delta >= 0n
      ? await tx.$queryRaw<Array<{ storageUsedBytes: bigint; maxStorageBytes: bigint }>>`
          UPDATE "Tenant"
          SET "storageUsedBytes" = "storageUsedBytes" + ${delta}, "updatedAt" = CURRENT_TIMESTAMP
          WHERE "id" = ${tenantId}
            AND "status" = 'ACTIVE'::"TenantStatus"
            AND "storageUsedBytes" + ${delta} <= "maxStorageBytes"
          RETURNING "storageUsedBytes", "maxStorageBytes"
        `
      : await tx.$queryRaw<Array<{ storageUsedBytes: bigint; maxStorageBytes: bigint }>>`
          UPDATE "Tenant"
          SET "storageUsedBytes" = GREATEST(0, "storageUsedBytes" + ${delta}),
              "updatedAt" = CURRENT_TIMESTAMP
          WHERE "id" = ${tenantId}
          RETURNING "storageUsedBytes", "maxStorageBytes"
        `;
  if (rows[0]) return rows[0];
  const tenant = await tx.tenant.findUnique({ where: { id: tenantId } });
  if (!tenant || tenant.status !== "ACTIVE") {
    throw new TenantOperationError("این فضای کاری فعال نیست.", 423, "TENANT_INACTIVE");
  }
  throw new TenantQuotaError("STORAGE_QUOTA", "فضای ذخیره‌سازی این فضا تکمیل شده است.");
}

export async function releaseTenantStorage(
  tx: QuotaTx,
  tenantId: string,
  bytes: bigint | number,
) {
  const amount = typeof bytes === "bigint" ? bytes : BigInt(bytes);
  return reserveTenantStorage(tx, tenantId, amount > 0n ? -amount : amount);
}

const SECRET_KEY = /(password|passphrase|token|secret|cookie|authorization|hash)/i;

function sanitizeAuditValue(value: unknown, depth: number): unknown {
  if (depth > 4) return "[truncated]";
  if (value === null || typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value === "string") return value.slice(0, 1000);
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => sanitizeAuditValue(item, depth + 1));
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !SECRET_KEY.test(key))
        .slice(0, 50)
        .map(([key, item]) => [key.slice(0, 100), sanitizeAuditValue(item, depth + 1)]),
    );
  }
  return String(value).slice(0, 1000);
}

export function sanitizeAuditMetadata(
  metadata?: Record<string, unknown> | null,
): Prisma.InputJsonObject | undefined {
  if (!metadata) return undefined;
  return sanitizeAuditValue(metadata, 0) as Prisma.InputJsonObject;
}

export type AuditInput = {
  context?: SessionContext | null;
  actorUserId?: string | null;
  effectiveUserId?: string | null;
  tenantId?: string | null;
  action: string;
  outcome?: AuditOutcome;
  targetType: string;
  targetId?: string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
};

export async function writeAudit(input: AuditInput): Promise<void> {
  const context = input.context;
  await prisma.auditLog.create({
    data: {
      tenantId: input.tenantId === undefined ? context?.activeTenantId : input.tenantId,
      actorUserId: input.actorUserId ?? context?.actorUserId ?? context?.userId ?? null,
      effectiveUserId:
        input.effectiveUserId ?? (context?.actorUserId ? context.userId : null),
      action: input.action,
      outcome: input.outcome || "SUCCESS",
      targetType: input.targetType,
      targetId: input.targetId || null,
      metadata: sanitizeAuditMetadata(input.metadata),
      ipAddress: input.ipAddress?.slice(0, 128) || null,
      userAgent: input.userAgent?.slice(0, 500) || null,
      requestId: input.requestId?.slice(0, 128) || null,
    },
  });
}

export type TenantUsage = {
  memberCount: number;
  bookCount: number;
  storageBytes: number;
  memberPercent: number;
  bookPercent: number;
  storagePercent: number;
};

function percent(used: number, maximum: number): number {
  if (maximum <= 0) return used > 0 ? 100 : 0;
  return Math.round((used / maximum) * 1000) / 10;
}

export async function getTenantUsage(tenantId: string): Promise<TenantUsage> {
  const [tenant, memberCount, bookCount] = await Promise.all([
    prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } }),
    prisma.tenantMembership.count({ where: { tenantId, status: "ACTIVE" } }),
    prisma.book.count({ where: { tenantId, deletedAt: null } }),
  ]);
  const storageBytes = Number(tenant.storageUsedBytes);
  const usage = {
    memberCount,
    bookCount,
    storageBytes,
    memberPercent: percent(memberCount, tenant.maxMembers),
    bookPercent: percent(bookCount, tenant.maxBooks),
    storagePercent: percent(storageBytes, Number(tenant.maxStorageBytes)),
  };
  const now = new Date();
  const capturedDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  await prisma.tenantUsageSnapshot.upsert({
    where: { tenantId_capturedDate: { tenantId, capturedDate } },
    create: {
      tenantId,
      capturedDate,
      memberCount,
      bookCount,
      storageBytes: tenant.storageUsedBytes,
    },
    update: { memberCount, bookCount, storageBytes: tenant.storageUsedBytes },
  });
  return usage;
}

export function tenantQuotaDTO(tenant: Pick<Tenant, "maxMembers" | "maxBooks" | "maxStorageBytes">) {
  return {
    maxMembers: tenant.maxMembers,
    maxBooks: tenant.maxBooks,
    maxStorageBytes: Number(tenant.maxStorageBytes),
  };
}

export async function assertMembershipChangeKeepsOwner(
  tx: Prisma.TransactionClient,
  membership: TenantMembership,
  next: { role?: MembershipRole; status?: MembershipStatus },
): Promise<void> {
  const removesActiveOwner =
    membership.role === "OWNER" &&
    membership.status === "ACTIVE" &&
    (next.role && next.role !== "OWNER" || next.status === "SUSPENDED");
  if (!removesActiveOwner) return;
  await lockQuota(tx, membership.tenantId, "owner");
  const activeOwners = await tx.tenantMembership.count({
    where: { tenantId: membership.tenantId, role: "OWNER", status: "ACTIVE" },
  });
  if (activeOwners <= 1) {
    throw new TenantOperationError(
      "آخرین مالک فعال را نمی‌توان حذف، تعلیق یا تنزل داد. ابتدا مالکیت را منتقل کنید.",
      409,
      "LAST_ACTIVE_OWNER",
    );
  }
}

export async function assertPlatformUserChangeKeepsSuperAdmin(
  tx: Prisma.TransactionClient,
  user: { id: string; isSuperAdmin: boolean; status: UserStatus; deletedAt: Date | null },
  next: { isSuperAdmin?: boolean; status?: UserStatus; deletedAt?: Date | null },
): Promise<void> {
  const removesActiveSuperAdmin =
    user.isSuperAdmin &&
    user.status === "ACTIVE" &&
    !user.deletedAt &&
    (next.isSuperAdmin === false || next.status === "SUSPENDED" || Boolean(next.deletedAt));
  if (!removesActiveSuperAdmin) return;
  await tx.$queryRaw`
    SELECT pg_advisory_xact_lock(hashtextextended('platform-superadmin-invariant', 0))::text
  `;
  const count = await tx.user.count({
    where: { isSuperAdmin: true, status: "ACTIVE", deletedAt: null },
  });
  if (count <= 1) {
    throw new TenantOperationError(
      "آخرین مدیر کل فعال را نمی‌توان تعلیق یا تنزل داد.",
      409,
      "LAST_ACTIVE_SUPERADMIN",
    );
  }
}
