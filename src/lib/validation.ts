import { z } from "zod";

/** Shared Zod schemas for API request bodies. Persian text is unrestricted Unicode. */

const nonEmpty = z.string().trim().min(1, "الزامی است").max(200);
const optionalText = z.string().trim().max(2000).optional().default("");

export const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, "رمز عبور فعلی را وارد کنید.").max(200),
    newPassword: z
      .string()
      .min(12, "رمز عبور جدید باید دست‌کم ۱۲ نویسه باشد.")
      .max(200, "رمز عبور جدید بیش از حد طولانی است."),
    confirmPassword: z.string().min(1, "تکرار رمز عبور را وارد کنید.").max(200),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    message: "رمز عبور جدید و تکرار آن یکسان نیستند.",
    path: ["confirmPassword"],
  });

export const groupCreateSchema = z.object({
  name: nonEmpty,
  theme: z.string().min(1).max(40).optional(),
});
export const groupUpdateSchema = z.object({
  name: nonEmpty.optional(),
  theme: z.string().min(1).max(40).optional(),
  sortOrder: z.number().int().min(0).optional(),
});
export const groupReorderSchema = z.object({
  order: z.array(z.string()).min(1),
});

export const bookCreateSchema = z.object({
  name: nonEmpty,
  description: optionalText,
  // Parent quick-add does not expose the organizational world hierarchy.
  // Existing callers may still choose a world explicitly.
  groupId: z.string().min(1).optional(),
});
export const bookUpdateSchema = z.object({
  name: nonEmpty.optional(),
  description: optionalText.optional(),
  sortOrder: z.number().int().min(0).optional(),
});
export const pageReorderSchema = z.object({
  // Ordered list of page ids reflecting the new right-to-left reading order (index 0 = page ۱).
  order: z.array(z.string()).min(1),
});

export const readerCreateSchema = z.object({
  name: nonEmpty,
});
export const readerUpdateSchema = z.object({
  name: nonEmpty.optional(),
  sortOrder: z.number().int().min(0).optional(),
});

const syncPointSchema = z.object({
  pageIndex: z.number().int().min(0),
  timeSec: z.number().min(0),
});

export const readingCreateSchema = z.object({
  bookId: z.string().min(1),
  readerId: z.string().min(1),
  durationSec: z.coerce.number().min(0).default(0),
  // Sync points arrive as a JSON array or JSON string.
  syncPoints: z.array(syncPointSchema).default([]),
  audioPath: z.string().min(1).optional(),
});

export const readingUpdateSchema = z.object({
  readerId: z.string().min(1).optional(),
  durationSec: z.coerce.number().min(0).optional(),
  syncPoints: z.array(syncPointSchema).optional(),
});

export const playbackProgressSchema = z.object({
  readingId: z.string().min(1),
  positionSec: z.coerce.number().finite().min(0),
  pageIndex: z.coerce.number().int().min(0),
  completed: z.boolean().optional().default(false),
});

export type SyncPointInput = z.infer<typeof syncPointSchema>;
