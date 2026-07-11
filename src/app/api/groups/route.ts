import { NextRequest } from "next/server";
import { prisma, notDeleted } from "@/lib/db";
import { ok, requireAuth, handleError } from "@/lib/api";
import { groupCreateSchema } from "@/lib/validation";
import { serializeGroup } from "@/lib/serialize";
import { DEFAULT_THEME_KEY } from "@/lib/themes";

// GET /api/groups — all non-deleted groups with their (non-deleted) book counts.
export async function GET() {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const groups = await prisma.group.findMany({
      where: notDeleted,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    // Count only non-deleted books per group.
    const counts = await prisma.book.groupBy({
      by: ["groupId"],
      where: notDeleted,
      _count: { _all: true },
    });
    const countMap = new Map(counts.map((c) => [c.groupId, c._count._all]));
    return ok(groups.map((g) => serializeGroup(g, countMap.get(g.id) ?? 0)));
  } catch (err) {
    return handleError(err);
  }
}

// POST /api/groups — create a group.
export async function POST(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => ({}));
    const { name, theme } = groupCreateSchema.parse(body);
    const max = await prisma.group.aggregate({ where: notDeleted, _max: { sortOrder: true } });
    const group = await prisma.group.create({
      data: { name, theme: theme || DEFAULT_THEME_KEY, sortOrder: (max._max.sortOrder ?? 0) + 1 },
    });
    return ok(serializeGroup(group, 0), { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
