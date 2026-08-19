"use client";

import Link from "next/link";
import {
  BookOpen,
  Building2,
  Database,
  ShieldAlert,
  UserRoundCheck,
} from "lucide-react";
import {
  AdminCard,
  AdminError,
  AdminLoading,
  PageHeading,
  StatCard,
  TenantPlanBadge,
  TenantStatusBadge,
} from "@/components/admin/AdminUi";
import { Num } from "@/components/forms";
import { useAdminOverview } from "@/lib/admin-hooks";
import { formatBytesFa, formatDateTimeFa } from "@/lib/admin-types";

export default function AdminOverviewPage() {
  const overview = useAdminOverview();

  return (
    <div className="mx-auto w-full max-w-[1280px]">
      <PageHeading
        title="نمای کلی سامانه"
        description="تصویری زنده از سازمان‌ها، اعضا، کتاب‌ها و مصرف فضای ذخیره‌سازی. اعداد این صفحه وضعیت فعلی سامانه‌اند."
        action={
          <Link
            href="/admin/tenants"
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#22201f] px-5 text-[12px] font-extrabold text-white"
          >
            مدیریت سازمان‌ها
          </Link>
        }
      />

      {overview.isLoading ? <AdminLoading /> : null}
      {overview.isError ? (
        <AdminError
          message={overview.error instanceof Error ? overview.error.message : undefined}
          retry={() => void overview.refetch()}
        />
      ) : null}
      {overview.data ? <OverviewContent data={overview.data} receivedAt={overview.dataUpdatedAt} /> : null}
    </div>
  );
}

function OverviewContent({ data, receivedAt }: { data: NonNullable<ReturnType<typeof useAdminOverview>["data"]>; receivedAt: number }) {
  const activePercent = data.tenants.total > 0
    ? Math.round((data.tenants.active / data.tenants.total) * 100)
    : 0;
  const recentSecurityExceptions = data.recentAudit.filter((event) => event.outcome !== "SUCCESS").length;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-sky-200 bg-sky-50 px-4 py-3 text-[10px] text-sky-950">
        <p><strong>تعریف نما:</strong> شمارش وضعیت فعلی همهٔ سازمان‌ها و محتوای غیرحذف‌شده در پایگاه اصلی.</p>
        <p className="font-bold">آخرین دریافت: {formatDateTimeFa(data.generatedAt || new Date(receivedAt).toISOString())} · نمای لحظه‌ای، بدون روند تاریخی</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="همهٔ سازمان‌ها"
          value={<Num>{data.tenants.total}</Num>}
          hint={`${data.tenants.createdLast30Days.toLocaleString("fa-IR")} سازمان تازه در ۳۰ روز اخیر`}
          icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
        />
        <StatCard
          label="اعضای فعال"
          value={<Num>{data.users.active}</Num>}
          hint={`از ${data.users.total.toLocaleString("fa-IR")} عضو ثبت‌شده`}
          icon={<UserRoundCheck className="h-5 w-5" aria-hidden="true" />}
          tone="green"
        />
        <StatCard
          label="کتاب‌ها"
          value={<Num>{data.content.books}</Num>}
          hint={`${data.content.publishedBooks.toLocaleString("fa-IR")} کتاب منتشرشده`}
          icon={<BookOpen className="h-5 w-5" aria-hidden="true" />}
          tone="blue"
        />
        <StatCard
          label="فضای مصرف‌شده"
          value={formatBytesFa(data.storageBytes)}
          hint={`${data.content.readings.toLocaleString("fa-IR")} قصهٔ ضبط‌شده`}
          icon={<Database className="h-5 w-5" aria-hidden="true" />}
          tone="purple"
        />
      </div>

      {(data.tenants.suspended > 0 || data.tenants.archived > 0 || recentSecurityExceptions > 0) ? (
        <section aria-labelledby="admin-attention-title" className="mt-4 rounded-[22px] border border-amber-300 bg-amber-50 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div><h2 id="admin-attention-title" className="text-[15px] font-extrabold text-amber-950">نیازمند پیگیری</h2><p className="mt-1 text-[10px] text-amber-900/70">موارد عملیاتی برجسته از نمای فعلی؛ برای تصمیم، جزئیات حساب یا رویداد را باز کنید.</p></div>
            <div className="flex flex-wrap gap-2">
              {data.tenants.suspended > 0 ? <Link href="/admin/tenants" className="min-h-11 rounded-full bg-white px-4 py-3 text-[10px] font-extrabold text-amber-950"><Num>{data.tenants.suspended}</Num> سازمان تعلیق‌شده</Link> : null}
              {data.tenants.archived > 0 ? <Link href="/admin/tenants" className="min-h-11 rounded-full bg-white px-4 py-3 text-[10px] font-extrabold text-slate-800"><Num>{data.tenants.archived}</Num> سازمان بایگانی</Link> : null}
              {recentSecurityExceptions > 0 ? <Link href="/admin/audit" className="min-h-11 rounded-full bg-white px-4 py-3 text-[10px] font-extrabold text-red-800"><Num>{recentSecurityExceptions}</Num> رخداد ناموفق در فهرست اخیر</Link> : null}
            </div>
          </div>
        </section>
      ) : null}

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,.8fr)]">
        <AdminCard>
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-extrabold">سازمان‌های تازه</h2>
              <p className="mt-1 text-[11px] text-muted-2">آخرین حساب‌های ساخته‌شده در سامانه</p>
            </div>
            <Link href="/admin/tenants" className="min-h-11 rounded-full bg-fill-2 px-4 py-3 text-[11px] font-bold">
              مشاهدهٔ همه
            </Link>
          </div>
          {data.recentTenants.length === 0 ? (
            <p className="mt-5 rounded-[16px] bg-fill-2 p-4 text-center text-[12px] text-muted-2">هنوز سازمانی ساخته نشده است.</p>
          ) : (
            <div className="mt-4 divide-y divide-black/5">
              {data.recentTenants.map((tenant) => (
                <Link
                  key={tenant.id}
                  href={`/admin/tenants/${encodeURIComponent(tenant.id)}`}
                  className="flex min-h-16 items-center gap-3 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-orange-100 font-extrabold text-orange-800">
                    {tenant.name.slice(0, 1)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-extrabold">{tenant.name}</span>
                    <span dir="ltr" className="mt-0.5 block truncate text-left text-[10px] text-muted">{tenant.slug}</span>
                  </span>
                  <span className="hidden gap-1.5 sm:flex"><TenantPlanBadge plan={tenant.plan} /><TenantStatusBadge status={tenant.status} /></span>
                </Link>
              ))}
            </div>
          )}
        </AdminCard>

        <div className="grid gap-4">
          <AdminCard>
            <h2 className="text-[16px] font-extrabold">سلامت حساب‌ها</h2>
            <p className="mt-1 text-[11px] text-muted-2">سهم حساب‌های آمادهٔ استفاده از کل سازمان‌ها</p>
            <div className="mt-5 flex items-end gap-4">
              <span className="font-display text-[38px] font-extrabold text-emerald-700"><Num>{activePercent}</Num>٪</span>
              <div className="mb-2 h-3 flex-1 overflow-hidden rounded-full bg-fill-2" role="progressbar" aria-label="سهم سازمان‌های فعال" aria-valuemin={0} aria-valuemax={100} aria-valuenow={activePercent}>
                <div className="h-full rounded-full bg-emerald-600" style={{ width: `${activePercent}%` }} />
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-[14px] bg-emerald-50 p-2"><dt className="text-[10px] text-emerald-800">فعال</dt><dd className="mt-1 font-extrabold text-emerald-900"><Num>{data.tenants.active}</Num></dd></div>
              <div className="rounded-[14px] bg-amber-50 p-2"><dt className="text-[10px] text-amber-800">تعلیق</dt><dd className="mt-1 font-extrabold text-amber-900"><Num>{data.tenants.suspended}</Num></dd></div>
              <div className="rounded-[14px] bg-slate-100 p-2"><dt className="text-[10px] text-slate-600">بایگانی</dt><dd className="mt-1 font-extrabold text-slate-800"><Num>{data.tenants.archived}</Num></dd></div>
            </dl>
          </AdminCard>

          <AdminCard>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-violet-700" aria-hidden="true" />
              <h2 className="text-[16px] font-extrabold">آخرین رویدادهای مدیریتی</h2>
            </div>
            {data.recentAudit.length === 0 ? (
              <p className="mt-4 text-[11px] text-muted-2">رویدادی ثبت نشده است.</p>
            ) : (
              <ol className="mt-3 space-y-2">
                {data.recentAudit.slice(0, 4).map((event) => (
                  <li key={event.id} className="rounded-[14px] bg-fill-2 p-3">
                    <p className="truncate text-[11px] font-bold">{event.targetLabel || event.action}</p>
                    <p className="mt-1 text-[9px] text-muted">{formatDateTimeFa(event.createdAt)} · {event.actorDisplayName || event.actorUsername || "سامانه"}</p>
                  </li>
                ))}
              </ol>
            )}
            <Link href="/admin/audit" className="mt-3 inline-flex min-h-11 items-center rounded-full px-3 text-[11px] font-bold text-violet-800">گزارش کامل رویدادها</Link>
          </AdminCard>
        </div>
      </div>
    </>
  );
}
