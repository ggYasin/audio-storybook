"use client";

import { useEffect, useMemo, useState } from "react";
import { Eye, FilterX, ScrollText, Search } from "lucide-react";
import { BottomSheet } from "@/components/overlays";
import {
  AdminCard,
  AdminError,
  AdminLoading,
  PageHeading,
  Pagination,
} from "@/components/admin/AdminUi";
import { useAdminAudit } from "@/lib/admin-hooks";
import {
  formatDateTimeFa,
  redactAuditMetadata,
  type AuditEventDTO,
  type AuditListParams,
} from "@/lib/admin-types";
import { clsx } from "clsx";

const CONTROL = "h-12 rounded-[14px] border-2 border-field-border bg-white px-3 text-[12px] text-ink outline-none focus:border-accent";

export default function AdminAuditPage() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [action, setAction] = useState("");
  const [outcome, setOutcome] = useState<NonNullable<AuditListParams["outcome"]>>("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditEventDTO | null>(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const params = useMemo<AuditListParams>(() => ({
    q: query || undefined,
    action: action || undefined,
    outcome,
    from: from || undefined,
    to: to || undefined,
    page,
    pageSize: 30,
  }), [action, from, outcome, page, query, to]);
  const audit = useAdminAudit(params);

  const reset = () => {
    setSearch("");
    setQuery("");
    setAction("");
    setOutcome("ALL");
    setFrom("");
    setTo("");
    setPage(1);
  };

  return (
    <div className="mx-auto w-full max-w-[1280px]">
      <PageHeading
        title="گزارش رویدادها"
        description="ردپای تغییرات مدیریتی و رخدادهای امنیتی را جست‌وجو کنید. این گزارش فقط خواندنی است."
      />
      <AdminCard>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_180px_150px_150px_150px_auto]">
          <label className="relative block">
            <span className="sr-only">جست‌وجوی رویدادها</span>
            <Search className="pointer-events-none absolute right-4 top-3.5 h-5 w-5 text-muted" aria-hidden="true" />
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="کاربر، سازمان یا هدف…" className={`${CONTROL} w-full pr-11`} />
          </label>
          <label><span className="sr-only">نوع عملیات</span><input value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }} placeholder="نوع عملیات" className={`${CONTROL} w-full`} /></label>
          <label><span className="sr-only">نتیجه</span><select value={outcome} onChange={(event) => { setOutcome(event.target.value as typeof outcome); setPage(1); }} className={`${CONTROL} w-full`}><option value="ALL">همهٔ نتایج</option><option value="SUCCESS">موفق</option><option value="DENIED">ردشده</option><option value="FAILED">ناموفق</option></select></label>
          <label><span className="mb-1 block text-[9px] text-muted md:sr-only">از تاریخ</span><input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className={`${CONTROL} w-full`} aria-label="از تاریخ" /></label>
          <label><span className="mb-1 block text-[9px] text-muted md:sr-only">تا تاریخ</span><input type="date" value={to} min={from || undefined} onChange={(event) => { setTo(event.target.value); setPage(1); }} className={`${CONTROL} w-full`} aria-label="تا تاریخ" /></label>
          <button type="button" onClick={reset} className="flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-fill-2 px-4 text-[11px] font-bold"><FilterX className="h-4 w-4" />پاک‌کردن</button>
        </div>
      </AdminCard>

      <div className="mt-4">
        {audit.isLoading ? <AdminLoading /> : null}
        {audit.isError ? <AdminError message={audit.error instanceof Error ? audit.error.message : undefined} retry={() => void audit.refetch()} /> : null}
        {audit.data && audit.data.items.length === 0 ? (
          <AdminCard className="py-10 text-center"><ScrollText className="mx-auto h-10 w-10 text-muted" /><h2 className="mt-3 text-[14px] font-extrabold">رویدادی پیدا نشد</h2><p className="mt-1 text-[11px] text-muted-2">بازه یا فیلترها را تغییر دهید.</p></AdminCard>
        ) : null}
        {audit.data && audit.data.items.length > 0 ? (
          <>
            <div className="grid gap-3 lg:hidden">
              {audit.data.items.map((event) => <AuditCard key={event.id} event={event} onOpen={() => setSelected(event)} />)}
            </div>
            <AdminCard className="hidden overflow-x-auto p-0 lg:block">
              <table className="w-full min-w-[900px] text-right text-[11px]">
                <thead><tr className="border-b border-black/5 bg-fill-2/70 text-[10px] text-muted-2"><th className="px-5 py-4">زمان</th><th className="px-4 py-4">عملیات</th><th className="px-4 py-4">نتیجه</th><th className="px-4 py-4">اجراکننده</th><th className="px-4 py-4">سازمان</th><th className="px-4 py-4">هدف</th><th className="px-5 py-4"><span className="sr-only">جزئیات</span></th></tr></thead>
                <tbody className="divide-y divide-black/5">
                  {audit.data.items.map((event) => (
                    <tr key={event.id} className="hover:bg-orange-50/40">
                      <td className="whitespace-nowrap px-5 py-3 text-[10px] text-muted-2">{formatDateTimeFa(event.createdAt)}</td>
                      <td dir="ltr" className="px-4 py-3 text-left font-mono text-[10px] font-bold">{event.action}</td>
                      <td className="px-4 py-3"><OutcomeBadge outcome={event.outcome} /></td>
                      <td className="px-4 py-3"><p className="max-w-40 truncate">{event.actorDisplayName || "سامانه"}</p><p dir="ltr" className="max-w-40 truncate text-left text-[9px] text-muted">{event.actorUsername || ""}</p></td>
                      <td className="max-w-44 truncate px-4 py-3">{event.tenantName || "—"}</td>
                      <td className="max-w-44 truncate px-4 py-3">{event.targetLabel || event.targetType}</td>
                      <td className="px-5 py-3"><button type="button" onClick={() => setSelected(event)} className="grid h-11 w-11 place-items-center rounded-full bg-fill-2" aria-label={`جزئیات رویداد ${event.action}`}><Eye className="h-4 w-4" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </AdminCard>
            <Pagination pageInfo={audit.data.pagination} onPage={setPage} />
          </>
        ) : null}
      </div>

      <AuditDetail event={selected} onClose={() => setSelected(null)} />
    </div>
  );
}

function OutcomeBadge({ outcome }: { outcome: AuditEventDTO["outcome"] }) {
  const label = outcome === "SUCCESS" ? "موفق" : outcome === "DENIED" ? "ردشده" : "ناموفق";
  return <span className={clsx("inline-flex min-h-7 items-center rounded-full px-2.5 text-[10px] font-extrabold", outcome === "SUCCESS" ? "bg-emerald-100 text-emerald-800" : outcome === "DENIED" ? "bg-amber-100 text-amber-900" : "bg-red-100 text-red-800")}>{label}</span>;
}

function AuditCard({ event, onOpen }: { event: AuditEventDTO; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="w-full rounded-[20px] border border-black/5 bg-white p-4 text-right shadow-soft outline-none focus-visible:ring-2 focus-visible:ring-accent">
      <span className="flex items-start justify-between gap-3"><span dir="ltr" className="truncate text-left font-mono text-[11px] font-extrabold">{event.action}</span><OutcomeBadge outcome={event.outcome} /></span>
      <span className="mt-3 grid grid-cols-2 gap-2 text-[10px] text-muted-2"><span className="truncate">{event.actorDisplayName || event.actorUsername || "سامانه"}</span><span className="truncate text-left">{event.tenantName || "بدون سازمان"}</span></span>
      <span className="mt-2 block border-t border-black/5 pt-2 text-[9px] text-muted">{formatDateTimeFa(event.createdAt)}</span>
    </button>
  );
}

function AuditDetail({ event, onClose }: { event: AuditEventDTO | null; onClose: () => void }) {
  if (!event) return null;
  const metadata = redactAuditMetadata(event.metadata);
  return (
    <BottomSheet open title="جزئیات رویداد" onClose={onClose}>
      <dl className="grid gap-3 text-[12px] sm:grid-cols-2">
        <Detail label="زمان" value={formatDateTimeFa(event.createdAt)} />
        <Detail label="نتیجه" value={<OutcomeBadge outcome={event.outcome} />} />
        <Detail label="عملیات" value={<span dir="ltr" className="font-mono text-[11px]">{event.action}</span>} />
        <Detail label="شناسهٔ رویداد" value={<span dir="ltr" className="break-all font-mono text-[10px]">{event.id}</span>} />
        <Detail label="اجراکننده" value={event.actorDisplayName || event.actorUsername || "سامانه"} />
        <Detail label="سازمان" value={event.tenantName || "—"} />
        <Detail label="هدف" value={event.targetLabel || event.targetType} />
        <Detail label="نشانی شبکه" value={event.ipAddress || "—"} />
      </dl>
      {event.userAgent ? <div className="mt-3 rounded-[14px] bg-fill-2 p-3"><p className="text-[10px] font-bold text-muted-2">مرورگر</p><p dir="ltr" className="mt-1 break-all text-left font-mono text-[9px] leading-5">{event.userAgent}</p></div> : null}
      {metadata ? <div className="mt-3"><p className="mb-1 text-[10px] font-bold text-muted-2">اطلاعات تکمیلی (مقادیر حساس پنهان شده‌اند)</p><pre dir="ltr" className="max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-[14px] bg-[#22201f] p-4 text-left font-mono text-[10px] leading-5 text-white">{JSON.stringify(metadata, null, 2)}</pre></div> : null}
    </BottomSheet>
  );
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-[14px] bg-fill-2 p-3"><dt className="text-[9px] font-bold text-muted">{label}</dt><dd className="mt-1 break-words font-bold">{value}</dd></div>;
}
