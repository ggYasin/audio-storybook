import type { NextRequest } from "next/server";
import { ApiError } from "./api";

/** Parse either an HTTP If-Match token (`"12"`, `W/"12"`, or `12`) or the JSON fallback. */
export function expectedRevision(
  req: NextRequest,
  bodyRevision?: number,
): number | undefined {
  const header = req.headers.get("if-match")?.trim();
  if (!header) return bodyRevision;
  const normalized = header.replace(/^W\//, "").replace(/^"|"$/g, "");
  const value = Number(normalized);
  if (!Number.isInteger(value) || value < 1) {
    throw new ApiError("نسخهٔ کتاب نامعتبر است؛ صفحه را تازه‌سازی کنید.", 400);
  }
  return value;
}

export function assertBookRevision(
  currentRevision: number,
  expected: number | undefined,
): void {
  // Revision remains optional during the one-release legacy compatibility window.
  if (expected !== undefined && expected !== currentRevision) {
    throw new ApiError("کتاب در دستگاه دیگری تغییر کرده است؛ صفحه را تازه‌سازی کنید.", 409, {
      currentRevision,
    });
  }
}

export function revisionHeaders(contentRevision: number): HeadersInit {
  return { ETag: `"${contentRevision}"` };
}
