/** Thin browser fetch wrapper. Throws ApiError with the server's Persian message on failure. */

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
    if (res.status === 401 && typeof window !== "undefined") {
      // Session expired/invalid — bounce to login.
      window.location.href = "/login";
    }
    throw new ApiError(message, res.status);
  }
  return body as T;
}

export async function apiGet<T>(url: string): Promise<T> {
  return parse<T>(await fetch(url, { cache: "no-store" }));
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
