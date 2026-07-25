"use client";

import { useState } from "react";
import { LogOut, User } from "lucide-react";
import { Screen, Content, Header, BackButton } from "@/components/ui";
import { ConfirmDialog } from "@/components/overlays";
import { apiJson } from "@/lib/client";
import { clearPrivateOfflineData } from "@/lib/offlineStore";
import { t } from "@/lib/strings";

/** B8 · Settings. Account/sign-out rows; app version pinned at the bottom. */
export default function SettingsPage() {
  const [confirm, setConfirm] = useState(false);
  const [loading, setLoading] = useState(false);

  const signOut = async () => {
    setLoading(true);
    try {
      await apiJson("/api/auth/logout", "POST");
      await clearPrivateOfflineData();
      // A full navigation also drops authenticated query data held in memory.
      window.location.replace("/login");
    } catch {
      setLoading(false);
      setConfirm(false);
    }
  };

  return (
    <Screen mode="parent" className="max-w-none!">
      <Header title={t.settings} back={<BackButton href="/parent" />} bordered />
      <Content className="mx-auto flex w-full max-w-[880px] flex-col pb-10">
        <p className="mb-4 mt-2 text-[14px] leading-7 text-muted-2">تنظیمات سادهٔ حساب والدین.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex min-h-24 items-center gap-3 rounded-[22px] bg-surface p-4 shadow-soft">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-fill-2 text-muted-2">
              <User className="h-5 w-5" />
            </span>
            <span className="flex-1 text-[16px] font-bold text-ink">{t.account}</span>
          </div>

          <button
            type="button"
            onClick={() => setConfirm(true)}
            className="flex min-h-24 items-center gap-3 rounded-[22px] bg-surface p-4 text-right shadow-soft transition hover:-translate-y-0.5 active:scale-[0.99]"
          >
            <span className="grid h-10 w-10 place-items-center rounded-full bg-danger-bg text-danger-text">
              <LogOut className="h-5 w-5" />
            </span>
            <span className="flex-1 text-[16px] font-bold text-danger-text">{t.signOut}</span>
          </button>
        </div>
      </Content>


      <ConfirmDialog
        open={confirm}
        title={t.signOut}
        message={t.signInPrompt}
        confirmLabel={t.signOut}
        loading={loading}
        onCancel={() => setConfirm(false)}
        onConfirm={signOut}
      />
    </Screen>
  );
}
