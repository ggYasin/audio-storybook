/** Thin browser fetch wrapper. Throws ApiError with the server's Persian message on failure. */

import { offlineApiCacheKind } from "./offline-routes";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function parse<T>(res: Response): Promise<T> {
  const isJson = res.headers.get("content-type")?.includes("application/json");
  const body = isJson ? await res.json() : null;
  if (!res.ok) {
    const message = (body && body.error) || "خطایی رخ داد. دوباره تلاش کنید.";
    if (
      res.status === 401 &&
      typeof window !== "undefined" &&
      navigator.onLine &&
      window.location.pathname !== "/login"
    ) {
      // Session expired/invalid — bounce to login (only when online).
      window.location.href = "/login";
    }
    throw new ApiError(message, res.status);
  }
  return body as T;
}

export async function apiGet<T>(url: string): Promise<T> {
  try {
    return await parse<T>(await fetch(url));
  } catch (err) {
    // A real server response (for example 401 or 404) is authoritative. Only a
    // transport failure may fall back to the child's automatic offline cache.
    if (err instanceof ApiError) throw err;

    if (typeof window !== "undefined" && "caches" in window) {
      try {
        const pathname = new URL(url, window.location.origin).pathname;
        const cacheKind = offlineApiCacheKind(pathname);
        if (!cacheKind) throw err;
        // Never search every cache: a leftover V1 or precache response can carry page-level
        // timing that is incompatible with the spread-first reader.
        const cache = await caches.open(
          cacheKind === "package" ? "api-data-v3" : "api-runtime-v3",
        );
        const cachedResponse = await cache.match(url);
        if (cachedResponse && cachedResponse.ok) {
          return (await cachedResponse.json()) as T;
        }
      } catch {
        /* ignore */
      }
    }
    throw err;
  }
}


export async function apiJson<T>(
  url: string,
  method: "POST" | "PATCH" | "PUT" | "DELETE",
  body?: unknown,
): Promise<T> {
  return parse<T>(
    await fetch(url, {
      method,
      headers: body ? { "content-type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    }),
  );
}

export async function apiForm<T>(
  url: string,
  form: FormData,
  method: "POST" | "PATCH" = "POST",
): Promise<T> {
  return parse<T>(await fetch(url, { method, body: form }));
}
