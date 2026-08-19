import { NextRequest } from "next/server";
import { prisma, notDeleted, orderedTransaction } from "@/lib/db";
import { ok, handleError } from "@/lib/api";
import { requireTenantAccess } from "@/lib/tenant-api";
import { groupCreateSchema } from "@/lib/validation";
import { serializeGroup } from "@/lib/serialize";
import { DEFAULT_THEME_KEY } from "@/lib/themes";

// GET /api/groups — all non-deleted groups with their (non-deleted) book counts.
export async function GET() {
  const access = await requireTenantAccess();
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const groups = await prisma.group.findMany({
      where: { tenantId, ...notDeleted },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: {
        books: {
          where: notDeleted,
          select: {
            publicationStatus: true,
            _count: {
              select: {
                pages: { where: { kind: "IMAGE" } },
                spreads: true,
                readings: { where: notDeleted },
              },
            },
          },
        },
      },
    });
    return ok(
      groups.map((g) =>
        serializeGroup(
          g,
          g.books.length,
          g.books.filter((book) => book.publicationStatus === "PUBLISHED").length,
        ),
      ),
    );
  } catch (err) {
    return handleError(err);
  }
}

// POST /api/groups — create a group.
export async function POST(req: NextRequest) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const body = await req.json().catch(() => ({}));
    const { name, theme } = groupCreateSchema.parse(body);
    const group = await orderedTransaction(`tenant:${tenantId}:group-display-order`, async (tx) => {
      const lastGroup = await tx.group.findFirst({
        where: { tenantId, ...notDeleted },
        orderBy: { sortOrder: "desc" },
        select: { sortOrder: true },
      });
      return tx.group.create({
        data: {
          name,
          tenantId,
          theme: theme || DEFAULT_THEME_KEY,
          sortOrder: (lastGroup?.sortOrder ?? -1) + 1,
        },
      });
    });
    return ok(serializeGroup(group, 0, 0), { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
