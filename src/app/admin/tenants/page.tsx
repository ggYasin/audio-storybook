"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowUpDown, Building2, Plus, Search, UsersRound } from "lucide-react";
import { BottomSheet } from "@/components/overlays";
import { Banner, FieldLabel, Num, TextArea, TextField } from "@/components/forms";
import {
  AdminCard,
  AdminError,
  AdminLoading,
  CopyOnceBox,
  PageHeading,
  Pagination,
  TenantPlanBadge,
  TenantStatusBadge,
} from "@/components/admin/AdminUi";
import { useAdminTenants, useCreateTenant } from "@/lib/admin-hooks";
import {
  formatBytesFa,
  tenantPlanLabel,
  tenantStatusLabel,
  type TenantCreateInput,
  type TenantListParams,
  type TenantPlan,
  type TenantStatus,
} from "@/lib/admin-types";

const SELECT_CLASS = "h-12 rounded-[14px] border-2 border-field-border bg-white px-3 text-[12px] font-bold text-ink outline-none focus:border-accent";

export default function AdminTenantsPage() {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState<TenantStatus | "ALL">("ALL");
  const [plan, setPlan] = useState<TenantPlan | "ALL">("ALL");
  const [sort, setSort] = useState<NonNullable<TenantListParams["sort"]>>("updatedAt");
  const [order, setOrder] = useState<NonNullable<TenantListParams["order"]>>("desc");
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const params = useMemo<TenantListParams>(() => ({
    q: debouncedSearch || undefined,
    status,
    plan,
    sort,
    order,
    page,
    pageSize: 20,
  }), [debouncedSearch, order, page, plan, sort, status]);
  const tenants = useAdminTenants(params);

  const resetFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setStatus("ALL");
    setPlan("ALL");
    setSort("updatedAt");
    setOrder("desc");
    setPage(1);
  };

  return (
    <div className="mx-auto w-full max-w-[1280px]">
      <PageHeading
        title="سازمان‌ها"
        description="حساب‌های سازمانی را پیدا کنید، ظرفیت و وضعیتشان را ببینید و تغییرات حساس را با تأیید روشن انجام دهید."
        action={
          <button type="button" onClick={() => setCreateOpen(true)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#22201f] px-5 text-[12px] font-extrabold text-white">
            <Plus className="h-4 w-4" aria-hidden="true" />
            سازمان تازه
          </button>
        }
      />

      <AdminCard>
        <div className="grid gap-3 lg:grid-cols-[minmax(240px,1fr)_repeat(4,auto)]">
          <label className="relative block">
            <span className="sr-only">جست‌وجوی سازمان</span>
            <Search className="pointer-events-none absolute right-4 top-3.5 h-5 w-5 text-muted" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="نام، شناسه یا نام کاربری مالک…"
              className="h-12 w-full rounded-[14px] border-2 border-field-border bg-white pr-11 pl-4 text-[13px] outline-none focus:border-accent"
            />
          </label>
          <label>
            <span className="sr-only">فیلتر وضعیت</span>
            <select value={status} onChange={(event) => { setStatus(event.target.value as TenantStatus | "ALL"); setPage(1); }} className={SELECT_CLASS}>
              <option value="ALL">همهٔ وضعیت‌ها</option>
              {(["ACTIVE", "SUSPENDED", "ARCHIVED"] as const).map((value) => <option key={value} value={value}>{tenantStatusLabel(value)}</option>)}
            </select>
          </label>
          <label>
            <span className="sr-only">فیلتر طرح</span>
            <select value={plan} onChange={(event) => { setPlan(event.target.value as TenantPlan | "ALL"); setPage(1); }} className={SELECT_CLASS}>
              <option value="ALL">همهٔ طرح‌ها</option>
              {(["FREE", "STANDARD", "PREMIUM", "ENTERPRISE"] as const).map((value) => <option key={value} value={value}>{tenantPlanLabel(value)}</option>)}
            </select>
          </label>
          <label>
            <span className="sr-only">مرتب‌سازی</span>
            <select value={sort} onChange={(event) => { setSort(event.target.value as typeof sort); setPage(1); }} className={SELECT_CLASS}>
              <option value="updatedAt">آخرین تغییر</option>
              <option value="createdAt">تاریخ ساخت</option>
              <option value="name">نام</option>
              <option value="members">تعداد اعضا</option>
              <option value="storage">فضای مصرفی</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => { setOrder((current) => current === "asc" ? "desc" : "asc"); setPage(1); }}
            className="flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-fill-2 px-4 text-[12px] font-bold"
            aria-label={order === "asc" ? "ترتیب صعودی؛ تغییر به نزولی" : "ترتیب نزولی؛ تغییر به صعودی"}
          >
            <ArrowUpDown className="h-4 w-4" aria-hidden="true" />
            {order === "asc" ? "صعودی" : "نزولی"}
          </button>
        </div>
      </AdminCard>

      <div className="mt-4">
        {tenants.isLoading ? <AdminLoading /> : null}
        {tenants.isError ? <AdminError message={tenants.error instanceof Error ? tenants.error.message : undefined} retry={() => void tenants.refetch()} /> : null}
        {tenants.data && tenants.data.items.length === 0 ? (
          <AdminCard className="py-10 text-center">
            <Building2 className="mx-auto h-10 w-10 text-muted" aria-hidden="true" />
            <h2 className="mt-3 text-[15px] font-extrabold">سازمانی پیدا نشد</h2>
            <p className="mt-1 text-[11px] text-muted-2">عبارت یا فیلترها را تغییر دهید.</p>
            <button type="button" onClick={resetFilters} className="mt-4 min-h-12 rounded-full bg-fill-2 px-5 text-[12px] font-bold">پاک‌کردن فیلترها</button>
          </AdminCard>
        ) : null}
        {tenants.data && tenants.data.items.length > 0 ? (
          <>
            <div className="grid gap-3 md:hidden">
              {tenants.data.items.map((tenant) => (
                <Link key={tenant.id} href={`/admin/tenants/${encodeURIComponent(tenant.id)}`} className="rounded-[20px] border border-black/5 bg-white p-4 shadow-soft outline-none focus-visible:ring-2 focus-visible:ring-accent">
                  <div className="flex items-start gap-3">
                    <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[15px] bg-orange-100 text-[17px] font-extrabold text-orange-800">{tenant.name.slice(0, 1)}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-[14px] font-extrabold">{tenant.name}</span><span dir="ltr" className="mt-0.5 block truncate text-left text-[10px] text-muted">{tenant.slug}</span></span>
                    <TenantStatusBadge status={tenant.status} />
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-black/5 pt-3 text-[10px] text-muted-2">
                    <span className="flex items-center gap-1"><UsersRound className="h-3.5 w-3.5" /><Num>{tenant.memberCount}</Num> عضو</span>
                    <span>{formatBytesFa(tenant.storageBytes)}</span>
                    <TenantPlanBadge plan={tenant.plan} />
                  </div>
                </Link>
              ))}
            </div>
            <AdminCard className="hidden overflow-x-auto p-0 md:block">
              <table className="w-full min-w-[820px] border-collapse text-right text-[12px]">
                <thead><tr className="border-b border-black/5 bg-fill-2/70 text-[10px] text-muted-2"><th className="px-5 py-4 font-bold">سازمان</th><th className="px-4 py-4 font-bold">وضعیت</th><th className="px-4 py-4 font-bold">طرح</th><th className="px-4 py-4 font-bold">مالک</th><th className="px-4 py-4 font-bold">اعضا</th><th className="px-4 py-4 font-bold">کتاب‌ها</th><th className="px-4 py-4 font-bold">فضا</th><th className="px-5 py-4"><span className="sr-only">عملیات</span></th></tr></thead>
                <tbody className="divide-y divide-black/5">
                  {tenants.data.items.map((tenant) => (
                    <tr key={tenant.id} className="hover:bg-orange-50/40">
                      <td className="px-5 py-3"><p className="max-w-56 truncate font-extrabold">{tenant.name}</p><p dir="ltr" className="mt-0.5 max-w-56 truncate text-left text-[9px] text-muted">{tenant.slug}</p></td>
                      <td className="px-4 py-3"><TenantStatusBadge status={tenant.status} /></td>
                      <td className="px-4 py-3"><TenantPlanBadge plan={tenant.plan} /></td>
                      <td className="px-4 py-3"><p className="max-w-40 truncate">{tenant.ownerDisplayName || "—"}</p><p dir="ltr" className="max-w-40 truncate text-left text-[9px] text-muted">{tenant.ownerUsername || ""}</p></td>
                      <td className="px-4 py-3"><Num>{tenant.memberCount}</Num></td>
                      <td className="px-4 py-3"><Num>{tenant.bookCount}</Num></td>
                      <td className="px-4 py-3 whitespace-nowrap">{formatBytesFa(tenant.storageBytes)}</td>
                      <td className="px-5 py-3 text-left"><Link href={`/admin/tenants/${encodeURIComponent(tenant.id)}`} className="inline-flex min-h-11 items-center rounded-full bg-fill-2 px-4 font-bold">جزئیات</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </AdminCard>
            <Pagination pageInfo={tenants.data.pagination} onPage={setPage} />
          </>
        ) : null}
      </div>

      <CreateTenantSheet open={createOpen} onClose={() => setCreateOpen(false)} />
    </div>
  );
}

function CreateTenantSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const create = useCreateTenant();
  const [result, setResult] = useState<Awaited<ReturnType<typeof create.mutateAsync>> | null>(null);
  const [form, setForm] = useState<TenantCreateInput>({
    name: "",
    slug: "",
    plan: "STANDARD",
    ownerUsername: "",
    ownerDisplayName: "",
    internalNotes: "",
  });

  const close = () => {
    if (create.isPending) return;
    setResult(null);
    create.reset();
    onClose();
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.name.trim() || !form.ownerUsername.trim()) return;
    try {
      const created = await create.mutateAsync({
        ...form,
        name: form.name.trim(),
        slug: form.slug?.trim() || undefined,
        ownerUsername: form.ownerUsername.trim(),
        ownerDisplayName: form.ownerDisplayName?.trim() || undefined,
        internalNotes: form.internalNotes?.trim() || undefined,
      });
      setResult(created);
    } catch {
      // The mutation exposes the server's safe message next to the form.
    }
  };

  return (
    <BottomSheet open={open} onClose={close} title={result ? "سازمان ساخته شد" : "ساخت سازمان تازه"}>
      {result ? (
        <div>
          <CopyOnceBox
            label={`پیوند دعوت مالک «${result.tenant.name}»`}
            value={result.inviteUrl}
            onDone={() => {
              const tenantId = result.tenant.id;
              close();
              router.push(`/admin/tenants/${encodeURIComponent(tenantId)}`);
            }}
          />
          <p className="mt-3 text-[10px] leading-5 text-muted-2">این پیوند در {new Date(result.invitationExpiresAt).toLocaleString("fa-IR")} منقضی می‌شود. گذرواژه‌ای برای مالک در این صفحه نمایش داده نمی‌شود.</p>
        </div>
      ) : (
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <div className="rounded-[16px] bg-sky-50 p-3 text-[11px] leading-6 text-sky-950">
            پس از ساخت، یک پیوند دعوت یک‌بارنمایش برای مالک می‌گیرید. مالک گذرواژه را خودش و در صفحه‌ای امن تعیین می‌کند.
          </div>
          <TextField label="نام سازمان" required autoFocus value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} />
          <TextField label="شناسهٔ کوتاه (اختیاری)" dir="ltr" placeholder="school-name" value={form.slug} onChange={(event) => setForm((current) => ({ ...current, slug: event.target.value }))} />
          <div>
            <FieldLabel htmlFor="tenant-plan">طرح</FieldLabel>
            <select id="tenant-plan" value={form.plan} onChange={(event) => setForm((current) => ({ ...current, plan: event.target.value as TenantPlan }))} className={`${SELECT_CLASS} w-full`}>
              {(["FREE", "STANDARD", "PREMIUM", "ENTERPRISE"] as const).map((value) => <option key={value} value={value}>{tenantPlanLabel(value)}</option>)}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="نام کاربری مالک" required dir="ltr" autoComplete="off" value={form.ownerUsername} onChange={(event) => setForm((current) => ({ ...current, ownerUsername: event.target.value }))} />
            <TextField label="نام نمایشی مالک (اختیاری)" value={form.ownerDisplayName} onChange={(event) => setForm((current) => ({ ...current, ownerDisplayName: event.target.value }))} />
          </div>
          <TextArea label="یادداشت داخلی (اختیاری)" value={form.internalNotes} onChange={(event) => setForm((current) => ({ ...current, internalNotes: event.target.value }))} />
          {create.isError ? <Banner>{create.error instanceof Error ? create.error.message : "ساخت سازمان انجام نشد."}</Banner> : null}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button type="button" onClick={close} className="min-h-12 flex-1 rounded-full bg-fill-2 px-4 text-[12px] font-bold">انصراف</button>
            <button type="submit" disabled={create.isPending || !form.name.trim() || !form.ownerUsername.trim()} className="min-h-12 flex-1 rounded-full bg-[#22201f] px-4 text-[12px] font-extrabold text-white disabled:opacity-50">{create.isPending ? "در حال ساخت…" : "ساخت و دریافت دعوت"}</button>
          </div>
        </form>
      )}
    </BottomSheet>
  );
}
