"use client";

import { clsx } from "clsx";
import { AlertCircle, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useState } from "react";
import { Num } from "@/components/forms";
import { formatBytesFa, quotaPercent, tenantPlanLabel, tenantStatusLabel, type PageInfo, type TenantPlan, type TenantStatus } from "@/lib/admin-types";

export function PageHeading({ title, description, action }: { title: string; description: string; action?: React.ReactNode }) {
  return <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><h1 className="font-display text-[24px] font-extrabold sm:text-[30px]">{title}</h1><p className="mt-1 max-w-3xl text-[12px] leading-6 text-muted-2 sm:text-[13px]">{description}</p></div>{action}</div>;
}

export function AdminCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={clsx("rounded-[22px] border border-black/5 bg-white p-4 shadow-soft sm:p-5", className)}>{children}</section>;
}

export function StatCard({ label, value, hint, icon, tone = "orange" }: { label: string; value: React.ReactNode; hint?: string; icon: React.ReactNode; tone?: "orange" | "green" | "blue" | "purple" }) {
  const colors = { orange: "bg-orange-100 text-orange-800", green: "bg-emerald-100 text-emerald-800", blue: "bg-sky-100 text-sky-800", purple: "bg-violet-100 text-violet-800" };
  return <AdminCard className="min-h-36"><div className={clsx("grid h-11 w-11 place-items-center rounded-[14px]", colors[tone])}>{icon}</div><p className="mt-4 text-[12px] font-bold text-muted-2">{label}</p><p className="mt-1 text-[25px] font-extrabold text-ink">{value}</p>{hint ? <p className="mt-1 text-[10px] leading-5 text-muted">{hint}</p> : null}</AdminCard>;
}

export function TenantStatusBadge({ status }: { status: TenantStatus }) {
  return <span className={clsx("inline-flex min-h-7 items-center rounded-full px-2.5 text-[10px] font-extrabold", status === "ACTIVE" ? "bg-emerald-100 text-emerald-800" : status === "SUSPENDED" ? "bg-amber-100 text-amber-900" : "bg-slate-200 text-slate-700")}>{tenantStatusLabel(status)}</span>;
}

export function TenantPlanBadge({ plan }: { plan: TenantPlan }) {
  return <span className="inline-flex min-h-7 items-center rounded-full bg-violet-100 px-2.5 text-[10px] font-extrabold text-violet-800">{tenantPlanLabel(plan)}</span>;
}

export function UsageMeter({ label, used, limit, format = "number" }: { label: string; used: number; limit: number; format?: "number" | "bytes" }) {
  const percent = quotaPercent(used, limit);
  const value = format === "bytes" ? `${formatBytesFa(used)} از ${formatBytesFa(limit)}` : `${used.toLocaleString("fa-IR")} از ${limit.toLocaleString("fa-IR")}`;
  return <div><div className="mb-1.5 flex items-center justify-between gap-3 text-[11px]"><span className="font-bold text-ink">{label}</span><span className="text-muted-2">{value}</span></div><div className="h-2.5 overflow-hidden rounded-full bg-fill-2" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}><div className={clsx("h-full rounded-full", percent >= 95 ? "bg-danger-text" : percent >= 80 ? "bg-amber-500" : "bg-emerald-600")} style={{ width: `${percent}%` }} /></div></div>;
}

export function AdminLoading() {
  return <div role="status" className="grid min-h-64 place-items-center text-muted-2"><span className="text-center"><Loader2 className="mx-auto h-8 w-8 animate-spin text-accent-2" /><span className="mt-2 block text-[12px]">در حال دریافت اطلاعات…</span></span></div>;
}

export function AdminError({ message, retry }: { message?: string; retry?: () => void }) {
  return <div role="alert" className="rounded-[20px] bg-danger-bg p-5 text-center text-danger-text"><AlertCircle className="mx-auto h-8 w-8" /><p className="mt-2 text-[13px] font-bold">{message || "دریافت اطلاعات انجام نشد."}</p>{retry ? <button type="button" onClick={retry} className="mt-3 min-h-12 rounded-full bg-white px-5 text-[12px] font-bold">تلاش دوباره</button> : null}</div>;
}

export function Pagination({ pageInfo, onPage }: { pageInfo: PageInfo; onPage: (page: number) => void }) {
  if (pageInfo.totalPages <= 1) return null;
  return <nav className="mt-4 flex items-center justify-between gap-3" aria-label="صفحه‌بندی"><button type="button" onClick={() => onPage(pageInfo.page - 1)} disabled={pageInfo.page <= 1} className="grid h-12 w-12 place-items-center rounded-full bg-fill-2 disabled:opacity-30" aria-label="صفحهٔ قبلی"><ChevronRight className="h-5 w-5" /></button><p className="text-[12px] font-bold text-muted-2">صفحه <Num>{pageInfo.page}</Num> از <Num>{pageInfo.totalPages}</Num> · <Num>{pageInfo.total}</Num> نتیجه</p><button type="button" onClick={() => onPage(pageInfo.page + 1)} disabled={pageInfo.page >= pageInfo.totalPages} className="grid h-12 w-12 place-items-center rounded-full bg-fill-2 disabled:opacity-30" aria-label="صفحهٔ بعدی"><ChevronLeft className="h-5 w-5" /></button></nav>;
}

export function CopyOnceBox({ label, value, onDone }: { label: string; value: string; onDone?: () => void }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(value);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };
  return <div role="status" className="rounded-[18px] border-2 border-emerald-300 bg-emerald-50 p-4 text-emerald-950"><p className="text-[13px] font-extrabold">{label}</p><p className="mt-1 text-[11px] leading-6">این پیوند فقط همین بار نمایش داده می‌شود. اکنون آن را کپی و از مسیر امن ارسال کنید.</p><div dir="ltr" className="mt-3 select-all break-all rounded-[12px] bg-white p-3 text-left font-mono text-[11px]" tabIndex={0}>{value}</div>{copyState === "copied" ? <p className="mt-2 text-[10px] font-bold" aria-live="polite">پیوند کپی شد.</p> : null}{copyState === "failed" ? <p className="mt-2 text-[10px] font-bold text-amber-900" aria-live="polite">کپی خودکار در دسترس نیست؛ متن پیوند را انتخاب و کپی کنید.</p> : null}<div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => void copy()} className="min-h-12 rounded-full bg-emerald-700 px-4 text-[12px] font-bold text-white">کپی پیوند</button>{onDone ? <button type="button" onClick={onDone} className="min-h-12 rounded-full bg-white px-4 text-[12px] font-bold">دیدم و بستم</button> : null}</div></div>;
}
