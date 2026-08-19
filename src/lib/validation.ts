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
  pageMode: z.enum(["SINGLE_PAGE", "DOUBLE_SPREAD"]).optional().default("SINGLE_PAGE"),
});
export const bookUpdateSchema = z.object({
  name: nonEmpty.optional(),
  description: optionalText.optional(),
  sortOrder: z.number().int().min(0).optional(),
  pageMode: z.enum(["SINGLE_PAGE", "DOUBLE_SPREAD"]).optional(),
  expectedRevision: z.coerce.number().int().min(1).optional(),
});
export const pageReorderSchema = z.object({
  // Ordered list of page ids reflecting the new right-to-left reading order (index 0 = page ۱).
  order: z.array(z.string().min(1)).min(1),
  expectedRevision: z.coerce.number().int().min(1).optional(),
});

export const blankPageCreateSchema = z.object({
  beforePageId: z.string().min(1).nullable().optional(),
  expectedRevision: z.coerce.number().int().min(1).optional(),
});

const normalizedPointSchema = z
  .object({
    x: z.number().finite().min(0).max(1),
    y: z.number().finite().min(0).max(1),
  })
  .strict();

/** Non-destructive scanner recipe accepted from the parent capture studio. */
export const captureEditRecipeSchema = z
  .object({
    version: z.literal(1),
    rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
    corners: z
      .object({
        tl: normalizedPointSchema,
        tr: normalizedPointSchema,
        br: normalizedPointSchema,
        bl: normalizedPointSchema,
      })
      .strict(),
    // This is the divider in the retained source. The canonical rendition is centered server-side.
    gutter: z.number().finite().min(0.25).max(0.75),
    preset: z.enum(["original", "auto", "color", "clear", "bw"]),
    intensity: z.number().finite().min(0).max(1),
  })
  .strict();

export const pageImportMetadataSchema = z.object({
  clientId: z.string().trim().min(1).max(200).optional(),
  gutterRatio: z.number().finite().gt(0).lt(1).optional(),
  editRecipe: captureEditRecipeSchema.optional(),
  originalImagePath: z.string().min(1).optional(),
  thumbnailPath: z.string().min(1).optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  mimeType: z.string().min(1).max(120).optional(),
  byteSize: z.number().int().nonnegative().optional(),
  checksum: z.string().min(1).max(200).optional(),
  processingVersion: z.number().int().min(1).optional(),
});

export const pageImportItemsSchema = z.array(pageImportMetadataSchema).max(40);

export const publishSchema = z.object({
  expectedRevision: z.coerce.number().int().min(1).optional(),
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

const spreadCueSchema = z.object({
  spreadId: z.string().min(1),
  timeSec: z.number().finite().min(0),
});

export const readingCreateSchema = z.object({
  bookId: z.string().min(1),
  readerId: z.string().min(1),
  durationSec: z.coerce.number().min(0).default(0),
  // Sync points arrive as a JSON array or JSON string.
  syncPoints: z.array(syncPointSchema).default([]),
  cues: z.array(spreadCueSchema).optional(),
  audioPath: z.string().min(1).optional(),
});

export const readingUpdateSchema = z.object({
  readerId: z.string().min(1).optional(),
  durationSec: z.coerce.number().min(0).optional(),
  syncPoints: z.array(syncPointSchema).optional(),
  cues: z.array(spreadCueSchema).optional(),
  expectedRevision: z.coerce.number().int().min(1).optional(),
});

export const readingCuesSchema = z.object({
  cues: z.array(spreadCueSchema),
  durationSec: z.coerce.number().finite().min(0).optional(),
  expectedRevision: z.coerce.number().int().min(1).optional(),
});

export const playbackProgressSchema = z
  .object({
    readingId: z.string().min(1),
    positionSec: z.coerce.number().finite().min(0),
    pageIndex: z.coerce.number().int().min(0).optional(),
    spreadId: z.string().min(1).optional(),
    spreadIndex: z.coerce.number().int().min(0).optional(),
    layoutRevision: z.coerce.number().int().min(1).optional(),
    completed: z.boolean().optional().default(false),
  })
  .refine(
    (value) =>
      value.pageIndex !== undefined ||
      value.spreadId !== undefined ||
      value.spreadIndex !== undefined,
    { message: "شناسهٔ صفحهٔ باز الزامی است." },
  );

export type SyncPointInput = z.infer<typeof syncPointSchema>;
export type SpreadCueInput = z.infer<typeof spreadCueSchema>;
export type PageImportMetadataInput = z.infer<typeof pageImportMetadataSchema>;
