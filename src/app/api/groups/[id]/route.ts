import { NextRequest } from "next/server";
import { prisma, notDeleted } from "@/lib/db";
import { ok, handleError, jsonError, NOT_FOUND } from "@/lib/api";
import { requireTenantAccess } from "@/lib/tenant-api";
import { groupUpdateSchema } from "@/lib/validation";
import { serializeGroup, serializeBookSummary } from "@/lib/serialize";

type Ctx = { params: Promise<{ id: string }> };

// GET /api/groups/[id] — group + its books (for bookshelf A2 / manage B2).
export async function GET(_req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess();
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const group = await prisma.group.findFirst({ where: { id, tenantId, ...notDeleted } });
    if (!group) return jsonError(NOT_FOUND, 404);

    const books = await prisma.book.findMany({
      where: { tenantId, groupId: id, ...notDeleted },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        _count: {
          select: {
            pages: { where: { kind: "IMAGE" } },
            spreads: true,
            readings: { where: notDeleted },
          },
        },
      },
    });

    return ok({
      group: serializeGroup(
        group,
        books.length,
        books.filter((book) => book.publicationStatus === "PUBLISHED").length,
      ),
      books: books.map((b) =>
        serializeBookSummary(b, b._count.pages, b._count.readings, b._count.spreads),
      ),
    });
  } catch (err) {
    return handleError(err);
  }
}

// PATCH /api/groups/[id]
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const data = groupUpdateSchema.parse(body);
    const existing = await prisma.group.findFirst({ where: { id, tenantId, ...notDeleted } });
    if (!existing) return jsonError(NOT_FOUND, 404);
    const group = await prisma.group.update({ where: { id, tenantId }, data });
    return ok(serializeGroup(group));
  } catch (err) {
    return handleError(err);
  }
}

// DELETE /api/groups/[id] — soft delete (recoverable).
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const { id } = await params;
    const existing = await prisma.group.findFirst({ where: { id, tenantId, ...notDeleted } });
    if (!existing) return jsonError(NOT_FOUND, 404);
    await prisma.group.update({
      where: { id, tenantId },
      data: { deletedAt: new Date() },
    });
    return ok({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
