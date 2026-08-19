"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Check,
  ChevronLeft,
  Loader2,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { apiGet, apiJson } from "@/lib/client";
import { clearPrivateOfflineData } from "@/lib/offlineStore";
import {
  workspaceRoleLabel,
  type AuthStateDTO,
} from "@/lib/auth-client";
import { Banner } from "@/components/forms";

export const AUTH_STATE_QUERY_KEY = ["auth", "me"] as const;

export function useAuthState() {
  return useQuery({
    queryKey: AUTH_STATE_QUERY_KEY,
    queryFn: () => apiGet<AuthStateDTO>("/api/auth/me"),
    staleTime: 15_000,
    retry: false,
  });
}

export function WorkspaceSwitcher({ compact = false }: { compact?: boolean }) {
  const auth = useAuthState();
  const queryClient = useQueryClient();
  const [switchingId, setSwitchingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const switchTo = async (tenantId: string) => {
    setError(null);
    setSwitchingId(tenantId);
    try {
      await apiJson("/api/auth/tenant", "POST", { tenantId });
      try {
        await clearPrivateOfflineData();
      } finally {
        queryClient.clear();
        // The server tenant has already changed. Never keep rendering the previous tenant's
        // in-memory data even if browser storage cleanup is unavailable.
        window.location.replace("/parent");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تغییر فضای کاری انجام نشد.");
      setSwitchingId(null);
    }
  };

  if (auth.isLoading) {
    return (
      <div role="status" className="grid min-h-28 place-items-center text-muted-2">
        <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
        <span className="sr-only">در حال دریافت فضاهای کاری…</span>
      </div>
    );
  }

  if (auth.isError || !auth.data) {
    return (
      <Banner>
        {auth.error instanceof Error ? auth.error.message : "اطلاعات حساب دریافت نشد."}
      </Banner>
    );
  }

  const { user, memberships, capabilities } = auth.data;
  const visibleMemberships = memberships.filter(
    (membership) => membership.tenant.status !== "ARCHIVED",
  );

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[15px] font-extrabold text-ink">{user.displayName}</p>
          <p dir="ltr" className="truncate text-left text-[12px] text-muted-2">
            @{user.username}
          </p>
        </div>
        {capabilities.platformAdmin ? (
          <Link
            href="/admin"
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-violet-100 px-4 text-[13px] font-bold text-violet-900"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            مدیریت سامانه
          </Link>
        ) : null}
      </div>

      {error ? <Banner>{error}</Banner> : null}

      {visibleMemberships.length === 0 ? (
        <div className="rounded-[18px] bg-fill-2 p-4 text-[13px] leading-7 text-muted-2">
          فضای کاری قابل استفاده‌ای برای این حساب وجود ندارد. مدیر سازمان باید عضویت شما را فعال
          کند.
        </div>
      ) : (
        <div className={compact ? "grid gap-2" : "grid gap-3 sm:grid-cols-2"}>
          {visibleMemberships.map((membership) => {
            const available =
              membership.status === "ACTIVE" && membership.tenant.status === "ACTIVE";
            const disabled = !available || !capabilities.switchTenant || Boolean(switchingId);
            return (
              <button
                key={membership.id}
                type="button"
                disabled={disabled || membership.selected}
                onClick={() => void switchTo(membership.tenant.id)}
                className="flex min-h-[82px] items-center gap-3 rounded-[18px] border border-hairline bg-white p-3 text-right shadow-soft outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-accent disabled:translate-y-0 disabled:cursor-default disabled:opacity-80"
              >
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-orange-100 text-orange-800">
                  {available ? (
                    <Building2 className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <LockKeyhole className="h-5 w-5" aria-hidden="true" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-extrabold text-ink">
                    {membership.tenant.name}
                  </span>
                  <span className="mt-1 block text-[11px] text-muted-2">
                    {membership.status === "SUSPENDED"
                      ? "عضویت شما تعلیق شده است"
                      : membership.tenant.status === "SUSPENDED"
                        ? membership.tenant.suspendedReason || "این فضا موقتاً تعلیق شده است"
                        : workspaceRoleLabel(membership.role)}
                  </span>
                </span>
                {switchingId === membership.tenant.id ? (
                  <Loader2 className="h-5 w-5 animate-spin text-accent-2" aria-hidden="true" />
                ) : membership.selected ? (
                  <span className="grid h-8 w-8 place-items-center rounded-full bg-emerald-100 text-emerald-800" title="فضای فعلی">
                    <Check className="h-4 w-4" aria-hidden="true" />
                  </span>
                ) : available && capabilities.switchTenant ? (
                  <ChevronLeft className="h-5 w-5 text-muted" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
