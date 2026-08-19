import { NextResponse } from "next/server";
import { getSessionContext, hasTenantRole, type SessionContext } from "./auth";

export type PlatformAccess =
  | { context: SessionContext; response: null }
  | { context: null; response: NextResponse };

export async function requirePlatformAdmin(): Promise<PlatformAccess> {
  const context = await getSessionContext();
  if (!context) {
    return {
      context: null,
      response: NextResponse.json({ error: "برای دسترسی باید وارد شوید." }, { status: 401 }),
    };
  }
  if (!context.isSuperAdmin || context.actorUserId) {
    return {
      context: null,
      response: NextResponse.json({ error: "دسترسی مدیر کل لازم است." }, { status: 403 }),
    };
  }
  return { context, response: null };
}

export type TenantAdminAccess =
  | { context: SessionContext; platformAdmin: boolean; response: null }
  | { context: null; platformAdmin: false; response: NextResponse };

/** Member/invitation administration is shared by platform admins and that tenant's ADMIN/OWNER. */
export async function requireTenantAdministrator(tenantId: string): Promise<TenantAdminAccess> {
  const context = await getSessionContext();
  if (!context) {
    return {
      context: null,
      platformAdmin: false,
      response: NextResponse.json({ error: "برای دسترسی باید وارد شوید." }, { status: 401 }),
    };
  }
  if (context.actorUserId) {
    return {
      context: null,
      platformAdmin: false,
      response: NextResponse.json({ error: "در حالت ورود موقت این عملیات مجاز نیست." }, { status: 403 }),
    };
  }
  const platformAdmin = context.isSuperAdmin;
  const tenantAdmin = context.activeTenantId === tenantId && hasTenantRole(context, "ADMIN");
  if (!platformAdmin && !tenantAdmin) {
    return {
      context: null,
      platformAdmin: false,
      response: NextResponse.json({ error: "دسترسی مدیریت اعضا لازم است." }, { status: 403 }),
    };
  }
  return { context, platformAdmin, response: null };
}
