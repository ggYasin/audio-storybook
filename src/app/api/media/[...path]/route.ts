import { NextRequest } from "next/server";
import { promises as fs } from "node:fs";
import {
  contentTypeForPath,
  resolveOwnedLegacyMediaPath,
  resolveTenantMediaPath,
} from "@/lib/media";
import { isOwnedLegacyMediaPath } from "@/lib/media-ownership";
import { requireTenantContext } from "@/lib/auth";

/**
 * Authenticated media streaming. Media is never public (requirements.md §5). Supports HTTP Range
 * so audio can seek without downloading the whole file.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const auth = await requireTenantContext();
  if (auth.response) return auth.response;
  const tenantId = auth.context.activeTenantId;

  const { path: segments } = await params;
  const relPath = segments.join("/");
  let abs = resolveTenantMediaPath(tenantId, relPath);
  if (!abs && (await isOwnedLegacyMediaPath(tenantId, relPath))) {
    abs = resolveOwnedLegacyMediaPath(tenantId, relPath);
  }
  if (!abs) return new Response("فایل پیدا نشد.", { status: 404 });

  let stat;
  try {
    stat = await fs.stat(abs);
  } catch {
    return new Response("فایل پیدا نشد.", { status: 404 });
  }
  if (!stat.isFile()) return new Response("فایل پیدا نشد.", { status: 404 });

  const contentType = contentTypeForPath(relPath);
  const total = stat.size;
  const range = req.headers.get("range");

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (match) {
      const requestedStart = match[1] ? Number.parseInt(match[1], 10) : null;
      const requestedEnd = match[2] ? Number.parseInt(match[2], 10) : null;
      const suffixLength = requestedStart === null ? requestedEnd : null;
      const start =
        suffixLength === null ? requestedStart! : Math.max(0, total - suffixLength);
      const end =
        suffixLength === null ? Math.min(requestedEnd ?? total - 1, total - 1) : total - 1;
      if (
        (requestedStart === null && (!suffixLength || suffixLength <= 0)) ||
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < 0 ||
        start >= total ||
        start > end
      ) {
        return new Response("بازهٔ درخواستی معتبر نیست.", {
          status: 416,
          headers: { "Content-Range": `bytes */${total}` },
        });
      }
      const chunkSize = end - start + 1;
      const buffer = Buffer.alloc(chunkSize);
      const handle = await fs.open(abs, "r");
      try {
        await handle.read(buffer, 0, chunkSize, start);
      } finally {
        await handle.close();
      }
      return new Response(buffer, {
        status: 206,
        headers: {
          "Content-Type": contentType,
          "Content-Length": String(chunkSize),
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": "private, max-age=3600",
          Vary: "Cookie",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
  }

  const data = await fs.readFile(abs);
  return new Response(data, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Length": String(total),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
      Vary: "Cookie",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
