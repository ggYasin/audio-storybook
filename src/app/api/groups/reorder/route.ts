import { NextRequest } from "next/server";
import { orderedTransaction } from "@/lib/db";
import { ApiError, ok, handleError } from "@/lib/api";
import { groupReorderSchema } from "@/lib/validation";
import { requireTenantAccess } from "@/lib/tenant-api";

// POST /api/groups/reorder — persist a new group order.
export async function POST(req: NextRequest) {
  const access = await requireTenantAccess("EDITOR");
  if (access.response) return access.response;
  const tenantId = access.context.activeTenantId;
  try {
    const body = await req.json().catch(() => ({}));
    const { order } = groupReorderSchema.parse(body);
    await orderedTransaction(`tenant:${tenantId}:group-display-order`, async (tx) => {
      const current = await tx.group.findMany({
        where: { tenantId, deletedAt: null },
        select: { id: true },
      });
      const currentIds = new Set(current.map((group) => group.id));
      if (
        order.length !== current.length ||
        new Set(order).size !== order.length ||
        order.some((id) => !currentIds.has(id))
      ) {
        throw new ApiError("ترتیب گروه‌ها باید همهٔ گروه‌های این فضا را دقیقاً یک بار دربر بگیرد.", 422);
      }
      for (const [index, id] of order.entries()) {
        await tx.group.update({ where: { id, tenantId }, data: { sortOrder: index } });
      }
    });
    return ok({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
