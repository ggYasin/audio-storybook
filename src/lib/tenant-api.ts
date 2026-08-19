import type { MembershipRole } from "@prisma/client";
import type { NextResponse } from "next/server";
import { hasTenantRole, requireTenantContext, type TenantSessionContext } from "./auth";
import { jsonError } from "./api";

export type TenantAccess =
  | { context: TenantSessionContext; response: null }
  | { context: null; response: NextResponse };

/**
 * Resolve a revalidated active-tenant session and enforce the content capability matrix.
 * Returning a normal response keeps authorization failures out of generic 500 error handling.
 */
export async function requireTenantAccess(
  minimum: MembershipRole = "VIEWER",
): Promise<TenantAccess> {
  const auth = await requireTenantContext();
  if (auth.response) return auth;
  if (!hasTenantRole(auth.context, minimum)) {
    return {
      context: null,
      response: jsonError("اجازهٔ انجام این کار را ندارید.", 403),
    };
  }
  return auth;
}
