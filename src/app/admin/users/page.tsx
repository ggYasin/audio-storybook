"use client";

import { useEffect, useMemo, useState } from "react";
import { KeyRound, Search, Shield, UserCog, UsersRound } from "lucide-react";
import { clsx } from "clsx";
import { ConfirmDialog, BottomSheet } from "@/components/overlays";
import { Banner, FieldLabel, Num } from "@/components/forms";
import { AdminCard, AdminError, AdminLoading, PageHeading, Pagination } from "@/components/admin/AdminUi";
import { useAdminUsers, useRevokeAdminUserSessions, useUpdateAdminUser } from "@/lib/admin-hooks";
import { formatDateTimeFa, hasAdminCapability, type AdminUserDTO, type AdminUserListParams, type AdminUserStatus } from "@/lib/admin-types";

const CONTROL = "h-12 rounded-[14px] border-2 border-field-border bg-white px-3 text-[12px] outline-none focus:border-accent";

export default function AdminUsersPage() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<AdminUserStatus | "ALL">("ALL");
  const [privilege, setPrivilege] = useState<NonNullable<AdminUserListParams["privilege"]>>("ALL");
  const [sort, setSort] = useState<NonNullable<AdminUserListParams["sort"]>>("lastLoginAt");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<AdminUserDTO | null>(null);
  const [revoke, setRevoke] = useState<AdminUserDTO | null>(null);
  const revokeMutation = useRevokeAdminUserSessions();

  useEffect(() => {
    const timeout = window.setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const params = useMemo<AdminUserListParams>(() => ({ q: query || undefined, status, privilege, sort, order: "desc", page, pageSize: 30 }), [page, privilege, query, sort, status]);
  const users = useAdminUsers(params);

  return (
    <div className="mx-auto w-full max-w-[1280px]">
      <PageHeading title="کاربران سامانه" description="کاربران را در تمام سازمان‌ها پیدا کنید، سطح مدیر سامانه و وضعیت حساب را کنترل کنید و نشست‌های مشکوک را باطل کنید." />
      <AdminCard>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(260px,1fr)_170px_180px_180px]">
          <label className="relative"><span className="sr-only">جست‌وجوی کاربر</span><Search className="pointer-events-none absolute right-4 top-3.5 h-5 w-5 text-muted" /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="نام کاربری یا نام نمایشی…" className={`${CONTROL} w-full pr-11`} /></label>
          <label><span className="sr-only">وضعیت حساب</span><select value={status} onChange={(event) => { setStatus(event.target.value as typeof status); setPage(1); }} className={`${CONTROL} w-full`}><option value="ALL">همهٔ وضعیت‌ها</option><option value="ACTIVE">فعال</option><option value="SUSPENDED">تعلیق‌شده</option></select></label>
          <label><span className="sr-only">سطح سامانه</span><select value={privilege} onChange={(event) => { setPrivilege(event.target.value as typeof privilege); setPage(1); }} className={`${CONTROL} w-full`}><option value="ALL">همهٔ دسترسی‌ها</option><option value="SUPERADMIN">مدیر سامانه</option><option value="MEMBER">کاربر عادی</option></select></label>
          <label><span className="sr-only">مرتب‌سازی</span><select value={sort} onChange={(event) => { setSort(event.target.value as typeof sort); setPage(1); }} className={`${CONTROL} w-full`}><option value="lastLoginAt">آخرین ورود</option><option value="createdAt">تاریخ ساخت</option><option value="username">نام کاربری</option><option value="memberships">تعداد عضویت</option></select></label>
        </div>
      </AdminCard>

      <div className="mt-4">
        {users.isLoading ? <AdminLoading /> : null}
        {users.isError ? <AdminError message={users.error instanceof Error ? users.error.message : undefined} retry={() => void users.refetch()} /> : null}
        {users.data && users.data.items.length === 0 ? <AdminCard className="py-10 text-center"><UsersRound className="mx-auto h-10 w-10 text-muted" /><h2 className="mt-3 text-[14px] font-extrabold">کاربری پیدا نشد</h2></AdminCard> : null}
        {users.data && users.data.items.length > 0 ? <><div className="grid gap-3 lg:hidden">{users.data.items.map((user) => <UserCard key={user.id} user={user} onEdit={() => setEditing(user)} onRevoke={() => setRevoke(user)} />)}</div><AdminCard className="hidden overflow-x-auto p-0 lg:block"><table className="w-full min-w-[880px] text-right text-[11px]"><thead><tr className="border-b border-black/5 bg-fill-2/70 text-[10px] text-muted-2"><th className="px-5 py-4">کاربر</th><th className="px-4 py-4">وضعیت</th><th className="px-4 py-4">دسترسی سامانه</th><th className="px-4 py-4">عضویت‌ها</th><th className="px-4 py-4">نشست‌ها</th><th className="px-4 py-4">آخرین ورود</th><th className="px-5 py-4">عملیات</th></tr></thead><tbody className="divide-y divide-black/5">{users.data.items.map((user) => <tr key={user.id} className="hover:bg-orange-50/40"><td className="px-5 py-3"><p className="max-w-48 truncate font-extrabold">{user.displayName || user.username}</p><p dir="ltr" className="max-w-48 truncate text-left text-[9px] text-muted">{user.username}</p></td><td className="px-4 py-3"><UserStatus status={user.status} /></td><td className="px-4 py-3">{user.isSuperAdmin ? <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-1.5 text-[9px] font-extrabold text-violet-900"><Shield className="h-3.5 w-3.5" />مدیر سامانه</span> : "عادی"}</td><td className="px-4 py-3"><Num>{user.membershipCount}</Num></td><td className="px-4 py-3"><Num>{user.activeSessionCount}</Num></td><td className="whitespace-nowrap px-4 py-3 text-[10px] text-muted-2">{user.lastLoginAt ? formatDateTimeFa(user.lastLoginAt) : "هرگز"}</td><td className="px-5 py-3"><UserActions user={user} onEdit={() => setEditing(user)} onRevoke={() => setRevoke(user)} /></td></tr>)}</tbody></table></AdminCard><Pagination pageInfo={users.data.pagination} onPage={setPage} /></> : null}
      </div>

      <EditUserSheet user={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog open={Boolean(revoke)} title="ابطال همهٔ نشست‌ها" message={<>{`همهٔ نشست‌های «${revoke?.displayName || revoke?.username || "این کاربر"}» در تمام سازمان‌ها باطل می‌شود و کاربر باید دوباره وارد شود.`}{revokeMutation.isError ? <span className="mt-2 block font-bold text-danger-text">{revokeMutation.error instanceof Error ? revokeMutation.error.message : "ابطال نشست‌ها انجام نشد."}</span> : null}</>} confirmLabel="ابطال نشست‌ها" loading={revokeMutation.isPending} onCancel={() => !revokeMutation.isPending && setRevoke(null)} onConfirm={() => { if (!revoke) return; void revokeMutation.mutateAsync(revoke.id).then(() => setRevoke(null)).catch(() => undefined); }} />
    </div>
  );
}

function UserStatus({ status }: { status: AdminUserStatus }) {
  return <span className={clsx("inline-flex rounded-full px-2.5 py-1.5 text-[9px] font-extrabold", status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900")}>{status === "ACTIVE" ? "فعال" : "تعلیق‌شده"}</span>;
}

function UserActions({ user, onEdit, onRevoke }: { user: AdminUserDTO; onEdit: () => void; onRevoke: () => void }) {
  const canEdit = hasAdminCapability(user.capabilities, "UPDATE_USER");
  const canRevoke = hasAdminCapability(user.capabilities, "REVOKE_SESSIONS");
  return <div className="flex flex-wrap gap-1.5">{canEdit ? <button type="button" onClick={onEdit} className="flex min-h-11 items-center gap-1 rounded-full bg-fill-2 px-3 text-[10px] font-bold"><UserCog className="h-3.5 w-3.5" />ویرایش</button> : null}{canRevoke && user.activeSessionCount > 0 ? <button type="button" onClick={onRevoke} className="grid h-11 w-11 place-items-center rounded-full bg-danger-bg text-danger-text" aria-label={`ابطال نشست‌های ${user.username}`}><KeyRound className="h-4 w-4" /></button> : null}{!canEdit && !canRevoke ? <span className="text-[9px] text-muted">فقط مشاهده</span> : null}</div>;
}

function UserCard({ user, onEdit, onRevoke }: { user: AdminUserDTO; onEdit: () => void; onRevoke: () => void }) {
  return <AdminCard><div className="flex items-start gap-3"><span className="grid h-12 w-12 place-items-center rounded-[15px] bg-sky-100 font-extrabold text-sky-900">{(user.displayName || user.username).slice(0, 1)}</span><div className="min-w-0 flex-1"><p className="truncate text-[13px] font-extrabold">{user.displayName || user.username}</p><p dir="ltr" className="truncate text-left text-[9px] text-muted">{user.username}</p></div><UserStatus status={user.status} /></div><div className="mt-3 flex items-center justify-between border-t border-black/5 pt-3 text-[10px] text-muted-2"><span><Num>{user.membershipCount}</Num> عضویت</span><span><Num>{user.activeSessionCount}</Num> نشست</span>{user.isSuperAdmin ? <span className="font-bold text-violet-800">مدیر سامانه</span> : null}</div><div className="mt-3"><UserActions user={user} onEdit={onEdit} onRevoke={onRevoke} /></div></AdminCard>;
}

function EditUserSheet({ user, onClose }: { user: AdminUserDTO | null; onClose: () => void }) {
  const update = useUpdateAdminUser();
  const [status, setStatus] = useState<AdminUserStatus>("ACTIVE");
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  useEffect(() => { if (user) { setStatus(user.status); setIsSuperAdmin(user.isSuperAdmin); update.reset(); } }, [user]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!user) return null;
  const changed = status !== user.status || isSuperAdmin !== user.isSuperAdmin;
  const submit = async () => { try { await update.mutateAsync({ userId: user.id, status, isSuperAdmin }); onClose(); } catch { /* Keep the safe error visible. */ } };
  return <BottomSheet open onClose={onClose} title="ویرایش حساب کاربر"><div className="rounded-[14px] bg-fill-2 p-3"><p className="text-[12px] font-extrabold">{user.displayName || user.username}</p><p dir="ltr" className="text-left text-[9px] text-muted">{user.username}</p></div><div className="mt-4 grid gap-4 sm:grid-cols-2"><div><FieldLabel htmlFor="global-user-status">وضعیت حساب</FieldLabel><select id="global-user-status" value={status} onChange={(event) => setStatus(event.target.value as AdminUserStatus)} className={`${CONTROL} w-full`}><option value="ACTIVE">فعال</option><option value="SUSPENDED">تعلیق‌شده</option></select></div><label className="flex min-h-12 items-center gap-3 rounded-[14px] border-2 border-field-border px-4 text-[12px] font-bold"><input type="checkbox" checked={isSuperAdmin} onChange={(event) => setIsSuperAdmin(event.target.checked)} className="h-5 w-5 accent-violet-700" />مدیر کل سامانه</label></div>{isSuperAdmin !== user.isSuperAdmin ? <Banner className="mt-3" tone="info">تغییر دسترسی مدیر کل یک رویداد امنیتی حساس است و در گزارش رویدادها ثبت می‌شود.</Banner> : null}{status === "SUSPENDED" ? <Banner className="mt-3">تعلیق حساب، دسترسی کاربر را در همهٔ سازمان‌ها قطع می‌کند.</Banner> : null}{update.isError ? <Banner className="mt-3">{update.error instanceof Error ? update.error.message : "تغییر حساب انجام نشد."}</Banner> : null}<div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row"><button type="button" onClick={onClose} className="min-h-12 flex-1 rounded-full bg-fill-2 text-[12px] font-bold">انصراف</button><button type="button" onClick={() => void submit()} disabled={!changed || update.isPending} className="min-h-12 flex-1 rounded-full bg-[#22201f] text-[12px] font-extrabold text-white disabled:opacity-40">{update.isPending ? "در حال ذخیره…" : "تأیید تغییر حساس"}</button></div></BottomSheet>;
}
