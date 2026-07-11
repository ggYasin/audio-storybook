import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { ok, requireAuth, handleError } from "@/lib/api";
import { groupReorderSchema } from "@/lib/validation";

// POST /api/groups/reorder — persist a new group order.
export async function POST(req: NextRequest) {
  const denied = await requireAuth();
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => ({}));
    const { order } = groupReorderSchema.parse(body);
    await prisma.$transaction(
      order.map((id, index) =>
        prisma.group.update({ where: { id }, data: { sortOrder: index } }),
      ),
    );
    return ok({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
