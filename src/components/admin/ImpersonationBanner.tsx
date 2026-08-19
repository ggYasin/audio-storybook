"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Eye, Loader2, LogOut, ShieldAlert } from "lucide-react";
import { useAdminSession, useStopImpersonation } from "@/lib/admin-hooks";

export const IMPERSONATION_WARNING_KEY = "storybook-admin-impersonation-warning-v1";
type ImpersonationWarning = {
  tenantId: string | null;
  tenantName: string;
  memberName: string;
  actorName: string;
  startedAt: string;
};

export function ImpersonationBanner() {
  const pathname = usePathname();
  const publicRoute = pathname === "/login" || pathname.startsWith("/invite/") || pathname.startsWith("/password-reset/");
  const session = useAdminSession(!publicRoute);
  const stop = useStopImpersonation();
  const [remembered, setRemembered] = useState<ImpersonationWarning | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const value = window.sessionStorage.getItem(IMPERSONATION_WARNING_KEY);
      if (value) setRemembered(JSON.parse(value) as ImpersonationWarning);
    } catch {
      // A warning stored only for resilience must never break the application shell.
    }
  }, []);

  useEffect(() => {
    if (!session.data) return;
    const live = session.data.impersonation
      ? {
          tenantId: session.data.impersonation.tenantId,
          tenantName: session.data.activeTenant?.name || "فضای کاری موقت",
          memberName: session.data.user.displayName || session.data.user.username,
          actorName:
            session.data.impersonation.actor.displayName ||
            session.data.impersonation.actor.username,
          startedAt: session.data.impersonation.startedAt,
        }
      : null;
    try {
      if (live) {
        window.sessionStorage.setItem(IMPERSONATION_WARNING_KEY, JSON.stringify(live));
        setRemembered(live);
      } else {
        window.sessionStorage.removeItem(IMPERSONATION_WARNING_KEY);
        setRemembered(null);
      }
    } catch {
      // The live session remains authoritative if storage is unavailable.
    }
  }, [session.data]);

  useEffect(() => {
    if (!publicRoute && !session.isError) return;
    try {
      window.sessionStorage.removeItem(IMPERSONATION_WARNING_KEY);
      setRemembered(null);
    } catch {
      // Ignore restricted storage; no remembered warning will be rendered after an auth error.
    }
  }, [publicRoute, session.isError]);

  const live = session.data?.impersonation
    ? {
        tenantId: session.data.impersonation.tenantId,
        tenantName: session.data.activeTenant?.name || "فضای کاری موقت",
        memberName: session.data.user.displayName || session.data.user.username,
        actorName:
          session.data.impersonation.actor.displayName ||
          session.data.impersonation.actor.username,
        startedAt: session.data.impersonation.startedAt,
      }
    : null;
  const impersonation = live ?? (session.isLoading ? remembered : null);
  if (!impersonation) return null;

  const exit = async () => {
    setError(null);
    try {
      await stop.mutateAsync();
      window.sessionStorage.removeItem(IMPERSONATION_WARNING_KEY);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "خروج از مشاهدهٔ موقت انجام نشد.");
    }
  };

  return (
    <>
    <div className="h-[76px] shrink-0 sm:h-[68px]" aria-hidden="true" />
    <aside
      role="alert"
      aria-label="هشدار مشاهدهٔ موقت حساب"
      className="fixed inset-x-2 top-[max(.5rem,env(safe-area-inset-top))] z-[140] mx-auto flex max-w-4xl flex-wrap items-center gap-2 rounded-[18px] border-2 border-amber-900 bg-amber-300 px-3 py-2 text-amber-950 shadow-[0_12px_35px_rgba(69,39,0,.35)] sm:inset-x-4 sm:px-4"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-950 text-amber-200">
        <ShieldAlert className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[12px] font-extrabold sm:text-[14px]">
          در حال مشاهده به‌جای «{impersonation.tenantName}» هستید
        </p>
        <p className="truncate text-[10px] sm:text-[11px]">
          <Eye className="ml-1 inline h-3.5 w-3.5" aria-hidden="true" />
          مدیر اصلی: {impersonation.actorName || "مدیر سامانه"}
          {impersonation.memberName ? ` · کاربر مقصد: ${impersonation.memberName}` : ""}
          {error ? ` · ${error}` : ""}
        </p>
      </div>
      <button
        type="button"
        onClick={() => void exit()}
        disabled={stop.isPending}
        className="flex min-h-12 items-center gap-2 rounded-full bg-amber-950 px-4 text-[12px] font-extrabold text-white disabled:opacity-60"
      >
        {stop.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
        خروج از مشاهده
      </button>
    </aside>
    </>
  );
}
