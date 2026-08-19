import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";

/**
 * Parent mode is an authoring surface. The arithmetic prompt remains a child-safety affordance,
 * while this server layout enforces the real tenant role boundary on every direct navigation.
 */
export default async function ParentLayout({ children }: { children: React.ReactNode }) {
  const context = await getSessionContext();
  if (!context) redirect("/login");
  if (!context.activeTenantId || context.tenantStatus !== "ACTIVE" || !context.role) {
    redirect(context.isSuperAdmin && !context.actorUserId ? "/admin" : "/workspace");
  }
  if (context.role === "VIEWER") redirect("/");
  return children;
}

