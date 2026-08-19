import { AdminShell } from "@/components/admin/AdminShell";
import { getSessionContext } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await getSessionContext();
  if (!session) redirect("/login");
  if (!session.isSuperAdmin || session.actorUserId) redirect("/parent");
  return <AdminShell>{children}</AdminShell>;
}
