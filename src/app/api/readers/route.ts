import { NextRequest } from "next/server";
import { prisma, notDeleted, orderedTransaction } from "@/lib/db";
import { ok, requireAuth, handleError } from "@/lib/api";
import { readerCreateSchema } from "@/lib/validation";
import { saveMedia } from "@/lib/media";
import { serializeReader } from "@/lib/serialize";

// GET /api/readers — all non-deleted reader profiles with reading counts.
export async function GET() {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const readers = await prisma.readerProfile.findMany({
      where: notDeleted,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: { _count: { select: { readings: { where: notDeleted } } } },
    });
    return ok(readers.map((r) => serializeReader(r, r._count.readings)));
  } catch (err) {
    return handleError(err);
  }
}

// POST /api/readers — create a reader (multipart: name + optional photo "file").
export async function POST(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const form = await req.formData();
    const { name } = readerCreateSchema.parse({ name: form.get("name") });
    const file = form.get("file");
    const photoPath = file instanceof File ? await saveMedia("avatars", file) : null;

    const reader = await orderedTransaction("reader-display-order", async (tx) => {
      const max = await tx.readerProfile.aggregate({
        where: notDeleted,
        _max: { sortOrder: true },
      });
      return tx.readerProfile.create({
        data: { name, photoPath, sortOrder: (max._max.sortOrder ?? -1) + 1 },
      });
    });
    return ok(serializeReader(reader, 0), { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
