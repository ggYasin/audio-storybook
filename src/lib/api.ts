import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { isAuthenticated, TenantAuthorizationError } from "./auth";
import { MediaError } from "./media";

/** Helpers for route handlers: consistent JSON shapes + Persian error messages. */

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function jsonError(messageFa: string, status = 400) {
  // All error text is Persian — no English ever reaches the user (requirements.md §6).
  return NextResponse.json({ error: messageFa }, { status });
}

export const UNAUTH = "برای دسترسی باید وارد شوید.";
export const NOT_FOUND = "موردی پیدا نشد.";
export const SERVER_ERROR = "خطای سرور رخ داد.";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly payload?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/** Guard: returns a 401 response if not authenticated, otherwise null. */
export async function requireAuth(): Promise<NextResponse | null> {
  if (await isAuthenticated()) return null;
  return jsonError(UNAUTH, 401);
}

/** Wrap a handler with auth + uniform error handling. */
export function withAuth(handler: () => Promise<NextResponse>) {
  return async (): Promise<NextResponse> => {
    const denied = await requireAuth();
    if (denied) return denied;
    try {
      return await handler();
    } catch (err) {
      return handleError(err);
    }
  };
}

export function handleError(err: unknown): NextResponse {
  if (err instanceof TenantAuthorizationError) {
    return jsonError(err.safeMessage, err.status);
  }
  if (err instanceof ApiError) {
    return NextResponse.json({ error: err.message, ...err.payload }, { status: err.status });
  }
  if (
    typeof err === "object" &&
    err !== null &&
    "safeMessage" in err &&
    typeof err.safeMessage === "string" &&
    "status" in err &&
    typeof err.status === "number"
  ) {
    const code = "code" in err && typeof err.code === "string" ? err.code : undefined;
    return NextResponse.json(
      { error: err.safeMessage, ...(code ? { code } : {}) },
      { status: err.status },
    );
  }
  if (err instanceof ZodError) {
    const first = err.issues[0]?.message || "ورودی نامعتبر است.";
    return jsonError(first, 422);
  }
  if (err instanceof MediaError) {
    return jsonError(err.message, 422);
  }
  // A body larger than the proxy accepts arrives truncated, so the multipart parse fails rather
  // than the upload being rejected outright. Say so, instead of a bare "server error".
  if (err instanceof TypeError && /parse body as FormData/i.test(err.message)) {
    return jsonError("حجم فایل ارسالی بیش از حد مجاز است.", 413);
  }

  // Structured JSON error logging for server diagnostics
  const errorObj = {
    timestamp: new Date().toISOString(),
    name: err instanceof Error ? err.name : "UnknownError",
    message: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack : undefined,
  };
  console.error("[API_ERROR]", JSON.stringify(errorObj));

  // Keep diagnostics in server logs only. Returning exception messages/stacks would expose
  // filesystem paths and implementation details to every signed-in child device, and may also
  // surface English internals in an otherwise Persian-only UI.
  return NextResponse.json({ error: SERVER_ERROR }, { status: 500 });
}
