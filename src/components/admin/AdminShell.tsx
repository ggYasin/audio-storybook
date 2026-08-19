"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";
import {
  Activity,
  Building2,
  ChevronLeft,
  LayoutDashboard,
  Library,
  ScrollText,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { Loading } from "@/components/ui";
import { useAdminSession } from "@/lib/admin-hooks";

const NAVIGATION = [
  { href: "/admin", label: "نمای کلی", icon: LayoutDashboard, exact: true },
  { href: "/admin/tenants", label: "سازمان‌ها", icon: Building2 },
  { href: "/admin/users", label: "کاربران", icon: UsersRound },
  { href: "/admin/audit", label: "گزارش رویدادها", icon: ScrollText },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const session = useAdminSession();

  if (session.isLoading) {
    return <div className="grid min-h-dvh place-items-center bg-[#f3f0e9]"><Loading /></div>;
  }

  if (session.isError || !session.data?.capabilities.platformAdmin) {
    return (
      <main className="grid min-h-dvh place-items-center bg-[#f3f0e9] p-5">
        <div className="w-full max-w-md rounded-[28px] bg-white p-7 text-center shadow-card">
          <ShieldCheck className="mx-auto h-12 w-12 text-danger-text" />
          <h1 className="mt-4 text-xl font-extrabold text-ink">دسترسی مدیر سامانه لازم است</h1>
          <p className="mt-2 text-[13px] leading-7 text-muted-2">
            این بخش فقط برای مدیر اصلی پلتفرم باز است. اگر دسترسی شما تازه تغییر کرده، دوباره وارد شوید.
          </p>
          <Link href="/parent" className="mt-5 inline-flex min-h-12 items-center rounded-full bg-fill-2 px-5 font-bold text-ink">
            بازگشت به برنامه
          </Link>
        </div>
      </main>
    );
  }

  const actorName = session.data.user.displayName || session.data.user.username;
  return (
    <div className="min-h-dvh bg-[#f3f0e9] text-ink">
      <a href="#admin-main" className="sr-only focus:not-sr-only focus:fixed focus:right-3 focus:top-3 focus:z-[160] focus:rounded-full focus:bg-white focus:px-4 focus:py-3">
        رفتن به محتوای اصلی
      </a>
      <div className="mx-auto grid min-h-dvh max-w-[1600px] lg:grid-cols-[250px_minmax(0,1fr)]">
        <aside className="hidden border-l border-black/5 bg-[#22201f] p-4 text-white lg:flex lg:flex-col">
          <Link href="/admin" className="flex min-h-14 items-center gap-3 rounded-[18px] px-3">
            <span className="grid h-11 w-11 place-items-center rounded-[14px] bg-accent-2"><ShieldCheck className="h-6 w-6" /></span>
            <span><span className="block font-display text-[17px] font-extrabold">مدیریت سامانه</span><span className="block text-[10px] text-white/50">کنترل و پشتیبانی سازمان‌ها</span></span>
          </Link>
          <nav className="mt-7 space-y-1" aria-label="بخش‌های مدیریت">
            {NAVIGATION.map((item) => {
              const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={clsx("flex min-h-12 items-center gap-3 rounded-[14px] px-3 text-[13px] font-bold transition", active ? "bg-white text-[#22201f]" : "text-white/65 hover:bg-white/8 hover:text-white")}>
                  <Icon className="h-5 w-5" /><span className="flex-1">{item.label}</span>{active ? <ChevronLeft className="h-4 w-4" /> : null}
                </Link>
              );
            })}
          </nav>
          <div className="mt-auto rounded-[18px] bg-white/8 p-3">
            <p className="truncate text-[12px] font-bold">{actorName}</p>
            <p className="mt-0.5 truncate text-[10px] text-white/50">{session.data.user.username}</p>
            <Link href="/parent" className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-[12px] bg-white/10 text-[11px] font-bold"><Library className="h-4 w-4" />ورود به کتابخانه</Link>
          </div>
        </aside>

        <div className="flex min-h-dvh min-w-0 flex-col">
          <header className="border-b border-black/5 bg-white/85 px-4 pb-2 pt-[max(.75rem,env(safe-area-inset-top))] backdrop-blur sm:px-6 lg:px-8">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700"><Activity className="h-3.5 w-3.5" />کنترل‌پنل فعال</p>
                <p className="truncate text-[13px] text-muted-2">{actorName}</p>
              </div>
              <Link href="/parent" className="flex min-h-12 items-center gap-2 rounded-full bg-fill-2 px-4 text-[12px] font-bold"><Library className="h-4 w-4" />برنامه</Link>
            </div>
            <nav className="no-scrollbar mt-3 flex gap-2 overflow-x-auto lg:hidden" aria-label="بخش‌های مدیریت">
              {NAVIGATION.map((item) => {
                const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
                const Icon = item.icon;
                return <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={clsx("flex min-h-12 shrink-0 items-center gap-2 rounded-full px-4 text-[12px] font-bold", active ? "bg-[#22201f] text-white" : "bg-fill-2 text-ink")}><Icon className="h-4 w-4" />{item.label}</Link>;
              })}
            </nav>
          </header>
          <main id="admin-main" className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
