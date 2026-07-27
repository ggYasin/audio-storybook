import { constants, promises as fs } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Public readiness probe: PostgreSQL 18 plus writable media storage. */
export async function GET() {
  try {
    const database = await prisma.$queryRaw<Array<{ version_num: number }>>`
      SELECT current_setting('server_version_num')::integer AS version_num
    `;
    if (Math.floor(Number(database[0]?.version_num) / 10_000) !== 18) {
      throw new Error("PostgreSQL 18 is required.");
    }

    const persistentRoot =
      process.env.PERSISTENT_STORAGE_PATH ||
      process.env.PERSISTENT_STORAGE ||
      process.env.PERSISTENT_STORAGE_DIR ||
      (process.env.NODE_ENV === "production" ? "/storage" : path.join(process.cwd(), "data"));
    const mediaRoot = path.resolve(process.env.MEDIA_ROOT || path.join(persistentRoot, "media"));

    await fs.mkdir(mediaRoot, { recursive: true });
    await fs.access(mediaRoot, constants.R_OK | constants.W_OK);

    return NextResponse.json({ status: "آماده" });
  } catch {
    return NextResponse.json({ status: "آماده نیست" }, { status: 503 });
  }
}
