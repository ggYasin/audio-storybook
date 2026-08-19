export type TenantStatus = "ACTIVE" | "SUSPENDED" | "ARCHIVED";
export type TenantPlan = "FREE" | "STANDARD" | "PREMIUM" | "ENTERPRISE";
export type AdminMemberRole = "OWNER" | "ADMIN" | "EDITOR" | "VIEWER";
export type AdminMemberStatus = "ACTIVE" | "SUSPENDED";

export type AdminSessionDTO = AuthStateDTO;

export type TenantQuotas = {
  maxStorageBytes: number;
  maxBooks: number;
  maxMembers: number;
};

export type TenantUsage = {
  storageBytes: number;
  bookCount: number;
  memberCount: number;
};

export type TenantSummaryDTO = {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  plan: TenantPlan;
  ownerDisplayName: string | null;
  ownerUsername: string | null;
  memberCount: number;
  bookCount: number;
  storageBytes: number;
  createdAt: string;
  updatedAt: string;
  suspendedAt?: string | null;
  archivedAt?: string | null;
};

export type TenantDetailDTO = TenantSummaryDTO & {
  notes: string;
  quotas: TenantQuotas;
  usage: TenantUsage;
  capabilities?: string[];
};

export type AdminOverviewDTO = {
  generatedAt?: string;
  tenants: {
    total: number;
    active: number;
    suspended: number;
    archived: number;
    createdLast30Days: number;
  };
  users: { total: number; active: number; invited: number };
  content: { books: number; publishedBooks: number; readings: number };
  storageBytes: number;
  recentTenants: TenantSummaryDTO[];
  recentAudit: AuditEventDTO[];
};

export type PageInfo = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export type PagedDTO<T> = {
  items: T[];
  pagination: PageInfo;
};

export type TenantListParams = {
  q?: string;
  status?: TenantStatus | "ALL";
  plan?: TenantPlan | "ALL";
  sort?: "updatedAt" | "createdAt" | "name" | "members" | "storage";
  order?: "asc" | "desc";
  page?: number;
  pageSize?: number;
};

export type TenantCreateInput = {
  name: string;
  slug?: string;
  plan: TenantPlan;
  ownerUsername: string;
  ownerDisplayName?: string;
  internalNotes?: string;
};

export type TenantCreateResult = {
  tenant: TenantDetailDTO;
  inviteUrl: string;
  invitationExpiresAt: string;
};

export type TenantUpdateInput = {
  name?: string;
  slug?: string;
  plan?: TenantPlan;
  internalNotes?: string | null;
  quotas?: Partial<TenantQuotas>;
};

export type AdminMemberDTO = {
  id: string;
  userId: string;
  tenantId: string;
  displayName: string | null;
  username: string;
  role: AdminMemberRole;
  status: AdminMemberStatus;
  lastActiveAt: string | null;
  createdAt: string;
  sessionCount: number;
  /** Security-sensitive controls are shown only when the server explicitly grants them. */
  capabilities?: string[];
};

export function hasAdminCapability(
  capabilities: readonly string[] | null | undefined,
  capability: string,
): boolean {
  const expected = capability.replace(/[.:-]/g, "_").toUpperCase();
  return Boolean(capabilities?.some((value) => value.replace(/[.:-]/g, "_").toUpperCase() === expected));
}

export type AdminInviteDTO = {
  id: string;
  tenantId: string;
  username: string;
  displayName: string | null;
  role: AdminMemberRole;
  expiresAt: string;
  createdAt: string;
};

export type TenantMembersDTO = {
  members: AdminMemberDTO[];
  invites: AdminInviteDTO[];
};

export type InviteCreateInput = {
  username: string;
  displayName?: string;
  role: AdminMemberRole;
};

export type InviteCreateResult = {
  invitation: AdminInviteDTO;
  inviteUrl: string;
};

export type PasswordResetResult = {
  resetUrl: string;
  expiresAt: string;
};

export type UsagePointDTO = {
  date: string;
  storageBytes: number;
  activeUsers: number;
};

export type TenantUsageDTO = {
  range: "7d" | "30d" | "90d";
  current: TenantUsage;
  quotas: TenantQuotas;
  series: UsagePointDTO[];
};

export type AuditEventDTO = {
  id: string;
  createdAt: string;
  action: string;
  outcome: "SUCCESS" | "DENIED" | "FAILED";
  actorId: string | null;
  actorDisplayName: string | null;
  actorUsername?: string | null;
  tenantId: string | null;
  tenantName: string | null;
  targetType: string;
  targetId: string | null;
  targetLabel: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  metadata?: Record<string, unknown> | null;
};

export type AuditListParams = {
  q?: string;
  tenantId?: string;
  actorId?: string;
  action?: string;
  outcome?: AuditEventDTO["outcome"] | "ALL";
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
};

export type AdminUserStatus = "ACTIVE" | "SUSPENDED";

export type AdminUserDTO = {
  id: string;
  username: string;
  displayName: string | null;
  status: AdminUserStatus;
  isSuperAdmin: boolean;
  membershipCount: number;
  activeSessionCount: number;
  lastLoginAt: string | null;
  createdAt: string;
  capabilities?: string[];
};

export type AdminUserListParams = {
  q?: string;
  status?: AdminUserStatus | "ALL";
  privilege?: "SUPERADMIN" | "MEMBER" | "ALL";
  sort?: "createdAt" | "lastLoginAt" | "username" | "memberships";
  order?: "asc" | "desc";
  page?: number;
  pageSize?: number;
};

const STATUS_LABELS: Record<TenantStatus, string> = {
  ACTIVE: "فعال",
  SUSPENDED: "تعلیق‌شده",
  ARCHIVED: "بایگانی‌شده",
};

const PLAN_LABELS: Record<TenantPlan, string> = {
  FREE: "رایگان",
  STANDARD: "استاندارد",
  PREMIUM: "حرفه‌ای",
  ENTERPRISE: "سازمانی",
};

const MEMBER_ROLE_LABELS: Record<AdminMemberRole, string> = {
  OWNER: "مالک",
  ADMIN: "مدیر",
  EDITOR: "ویرایشگر",
  VIEWER: "مشاهده‌گر",
};

export const tenantStatusLabel = (status: TenantStatus) => STATUS_LABELS[status];
export const tenantPlanLabel = (plan: TenantPlan) => PLAN_LABELS[plan];
export const memberRoleLabel = (role: AdminMemberRole) => MEMBER_ROLE_LABELS[role];

export function quotaPercent(used: number, limit: number): number {
  if (!Number.isFinite(used) || used <= 0) return 0;
  if (!Number.isFinite(limit) || limit <= 0) return 100;
  return Math.min(100, Math.max(0, (used / limit) * 100));
}

export function formatBytesFa(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  const units = ["بایت", "کیلوبایت", "مگابایت", "گیگابایت", "ترابایت"];
  if (safe < 1024) return `${Math.round(safe).toLocaleString("fa-IR")} ${units[0]}`;
  const exponent = Math.min(units.length - 1, Math.floor(Math.log(safe) / Math.log(1024)));
  const value = safe / 1024 ** exponent;
  return `${value.toLocaleString("fa-IR", { maximumFractionDigits: value < 10 ? 1 : 0 })} ${units[exponent]}`;
}

export function formatDateTimeFa(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("fa-IR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

const SENSITIVE_AUDIT_KEY = /(password|passcode|secret|token|cookie|authorization|inviteurl|reseturl)/i;

/** Defense in depth: audit metadata is server-generated, but credentials are never rendered. */
export function redactAuditMetadata(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[مقدار تو‌در‌تو]";
  if (Array.isArray(value)) return value.slice(0, 100).map((item) => redactAuditMetadata(item, depth + 1));
  if (!value || typeof value !== "object") return value;
  const redacted: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>).slice(0, 100)) {
    redacted[key] = SENSITIVE_AUDIT_KEY.test(key) ? "[پنهان‌شده]" : redactAuditMetadata(item, depth + 1);
  }
  return redacted;
}

export function toQueryString(values: Record<string, string | number | undefined | null>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null || value === "" || value === "ALL") continue;
    query.set(key, String(value));
  }
  const serialized = query.toString();
  return serialized ? `?${serialized}` : "";
}
import type { AuthStateDTO } from "./auth-client";
