import { NextRequest } from "next/server";
import { prisma, notDeleted, orderedTransaction } from "@/lib/db";
import { ok, handleError } from "@/lib/api";
import { readerCreateSchema } from "@/lib/validation";
import { saveMedia } from "@/lib/media";
import { serializeReader } from "@/lib/serialize";
import { deleteMedia } from "@/lib/media";
import { requireTenantAccess } from "@/lib/tenant-api";
import { tenantMediaPathsByteSize } from "@/lib/media-quota";
import { reserveTenantStorage } from "@/lib/tenancy";

// GET /api/readers — all non-deleted reader profiles with reading counts.
export async function GET() {
  const access = await requireTenantAccess();
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const readers = await prisma.readerProfile.findMany({
      where: { tenantId, ...notDeleted },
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
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  let photoPath: string | null = null;
  try {
    const form = await req.formData();
    const { name } = readerCreateSchema.parse({ name: form.get("name") });
    const file = form.get("file");
    photoPath = file instanceof File ? await saveMedia(tenantId, "avatars", file) : null;
    const stagedBytes = await tenantMediaPathsByteSize(tenantId, [photoPath]);

    const reader = await orderedTransaction(`tenant:${tenantId}:reader-display-order`, async (tx) => {
      await reserveTenantStorage(tx, tenantId, stagedBytes);
      const max = await tx.readerProfile.aggregate({
        where: { tenantId, ...notDeleted },
        _max: { sortOrder: true },
      });
      return tx.readerProfile.create({
        data: { tenantId, name, photoPath, sortOrder: (max._max.sortOrder ?? -1) + 1 },
      });
    });
    return ok(serializeReader(reader, 0), { status: 201 });
  } catch (err) {
    await deleteMedia(tenantId, photoPath);
    return handleError(err);
  }
}
