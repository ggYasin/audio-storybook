"use client";

import { WifiOff } from "lucide-react";
import { useOfflineStatus } from "@/lib/useOffline";
import { t } from "@/lib/strings";

export function OfflineBanner() {
  const { isOnline } = useOfflineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed top-0 inset-x-0 z-50 flex items-center justify-center gap-2 bg-amber-600 text-white px-4 py-2 text-[13px] font-bold shadow-md animate-fade-in">
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>{t.noConnection}</span>
    </div>
  );
}
