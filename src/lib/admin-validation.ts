import { z } from "zod";

export const tenantStatusSchema = z.enum(["ACTIVE", "SUSPENDED", "ARCHIVED"]);
export const tenantPlanSchema = z.enum(["FREE", "STANDARD", "PREMIUM", "ENTERPRISE"]);
export const membershipRoleSchema = z.enum(["OWNER", "ADMIN", "EDITOR", "VIEWER"]);
export const membershipStatusSchema = z.enum(["ACTIVE", "SUSPENDED"]);

const quotaSchema = z.object({
  maxMembers: z.coerce.number().int().min(1).max(100_000).optional(),
  maxBooks: z.coerce.number().int().min(0).max(10_000_000).optional(),
  maxStorageBytes: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
});

export const tenantCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  slug: z.string().trim().min(1).max(100).optional(),
  plan: tenantPlanSchema.default("FREE"),
  ownerUsername: z.string().trim().min(1).max(100),
  ownerDisplayName: z.string().trim().min(1).max(200).optional(),
  ownerEmail: z.string().trim().email().max(320).optional(),
  internalNotes: z.string().trim().max(4000).optional(),
  quotas: quotaSchema.optional(),
});

export const tenantUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    slug: z.string().trim().min(1).max(100).optional(),
    plan: tenantPlanSchema.optional(),
    internalNotes: z.string().trim().max(4000).nullable().optional(),
    quotas: quotaSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "دست‌کم یک تغییر لازم است.");

export const tenantActionSchema = z.object({
  action: z.enum(["SUSPEND", "REACTIVATE", "ARCHIVE", "RESTORE"]),
  reason: z.string().trim().max(1000).optional(),
});

export const invitationCreateSchema = z.object({
  username: z.string().trim().min(1).max(100),
  displayName: z.string().trim().min(1).max(200).optional(),
  email: z.string().trim().email().max(320).optional(),
  role: membershipRoleSchema.default("VIEWER"),
  expiresInDays: z.coerce.number().int().min(1).max(30).default(7),
});

export const invitationAcceptSchema = z
  .object({
    username: z.string().trim().min(1).max(100).optional(),
    displayName: z.string().trim().min(1).max(200).optional(),
    password: z.string().min(12).max(200).optional(),
    confirmPassword: z.string().min(1).max(200).optional(),
  })
  .refine(
    (value) => !value.password || value.password === value.confirmPassword,
    { path: ["confirmPassword"], message: "رمز عبور و تکرار آن یکسان نیستند." },
  );

export const memberUpdateSchema = z
  .object({
    role: membershipRoleSchema.optional(),
    status: membershipStatusSchema.optional(),
  })
  .refine((value) => value.role || value.status, "دست‌کم یک تغییر لازم است.");

export const platformUserUpdateSchema = z
  .object({
    displayName: z.string().trim().min(1).max(200).optional(),
    status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
    isSuperAdmin: z.boolean().optional(),
    restore: z.boolean().optional(),
    archive: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, "دست‌کم یک تغییر لازم است.");

export const passwordResetConsumeSchema = z
  .object({
    password: z.string().min(12).max(200),
    confirmPassword: z.string().min(1).max(200),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "رمز عبور و تکرار آن یکسان نیستند.",
  });

export const impersonationCreateSchema = z.object({
  userId: z.string().min(1).max(200),
  tenantId: z.string().min(1).max(200),
});
