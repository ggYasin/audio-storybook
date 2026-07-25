"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, User, HardDrive } from "lucide-react";
import { Screen, Content, Header, BackButton, Row } from "@/components/ui";
import { ConfirmDialog } from "@/components/overlays";
import { apiJson } from "@/lib/client";
import { t } from "@/lib/strings";

/** B8 · Settings. Account/sign-out rows; app version pinned at the bottom. */
export default function SettingsPage() {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [loading, setLoading] = useState(false);

  const signOut = async () => {
    setLoading(true);
    try {
      await apiJson("/api/auth/logout", "POST");
      router.replace("/login");
    } catch {
      setLoading(false);
      setConfirm(false);
    }
  };

  return (
    <Screen mode="parent">
      <Header title={t.settings} back={<BackButton href="/parent" />} bordered />
      <Content className="flex flex-col">
        <div className="flex flex-col gap-3 pt-1">
          <Row>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-fill-2 text-muted-2">
              <User className="h-5 w-5" />
            </span>
            <span className="flex-1 text-[16px] font-bold text-ink">{t.account}</span>
          </Row>

          <Row onClick={() => router.push("/parent/downloads")}>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-fill-2 text-accent-2">
              <HardDrive className="h-5 w-5" />
            </span>
            <span className="flex-1 text-[16px] font-bold text-ink">{t.manageDownloads}</span>
          </Row>

          <Row onClick={() => setConfirm(true)}>
            <span className="grid h-10 w-10 place-items-center rounded-full bg-danger-bg text-danger-text">
              <LogOut className="h-5 w-5" />
            </span>
            <span className="flex-1 text-[16px] font-bold text-danger-text">{t.signOut}</span>
          </Row>
        </div>
        <p className="fa-num mt-auto py-6 text-center text-[13px] text-muted">{t.version}</p>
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
