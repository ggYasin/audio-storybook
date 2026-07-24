import { NextRequest } from "next/server";
import { promises as fs } from "node:fs";
import { contentTypeForPath, resolveMediaPath } from "@/lib/media";
import { requireAuth } from "@/lib/api";

/**
 * Authenticated media streaming. Media is never public (requirements.md §5). Supports HTTP Range
 * so audio can seek without downloading the whole file.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const denied = await requireAuth();
  if (denied) return denied;

  const { path: segments } = await params;
  const relPath = segments.join("/");
  const abs = resolveMediaPath(relPath);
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
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (match) {
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? parseInt(match[2], 10) : total - 1;
      if (start >= total || start > end) {
        return new Response("بازهٔ درخواستی معتبر نیست.", {
          status: 416,
          headers: { "Content-Range": `bytes */${total}` },
        });
      }
      const handle = await fs.open(abs, "r");
      const chunkSize = end - start + 1;
      const buffer = Buffer.alloc(chunkSize);
      await handle.read(buffer, 0, chunkSize, start);
      await handle.close();
      return new Response(buffer, {
        status: 206,
        headers: {
          "Content-Type": contentType,
          "Content-Length": String(chunkSize),
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Accept-Ranges": "bytes",
          "Cache-Control": "private, max-age=3600",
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
    },
  });
}
