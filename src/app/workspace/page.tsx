"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { Content, Header, Screen } from "@/components/ui";
import { WorkspaceSwitcher } from "@/components/WorkspaceSwitcher";
import { apiJson } from "@/lib/client";
import { clearPrivateOfflineData } from "@/lib/offlineStore";

export default function WorkspacePage() {
  const [signingOut, setSigningOut] = useState(false);

  const signOut = async () => {
    setSigningOut(true);
    try {
      await apiJson("/api/auth/logout", "POST");
    } finally {
      await clearPrivateOfflineData();
      window.location.replace("/login");
    }
  };

  return (
    <Screen mode="parent" className="max-w-none!">
      <Header
        title="انتخاب فضای کاری"
        bordered
        action={
          <button
            type="button"
            onClick={() => void signOut()}
            disabled={signingOut}
            className="inline-flex min-h-12 items-center gap-2 rounded-full bg-fill-2 px-4 text-[13px] font-bold text-ink disabled:opacity-60"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            خروج
          </button>
        }
      />
      <Content className="mx-auto w-full max-w-[880px] pb-10">
        <section className="mt-3 rounded-[24px] bg-surface p-5 shadow-card sm:p-7">
          <h1 className="font-display text-[24px] font-extrabold text-ink">
            با کدام کتابخانه ادامه می‌دهید؟
          </h1>
          <p className="mb-5 mt-2 text-[14px] leading-7 text-muted-2">
            هر فضای کاری کتاب‌ها، صداها، اعضا و فایل‌های آفلاین مستقل خود را دارد.
          </p>
          <WorkspaceSwitcher />
        </section>
      </Content>
    </Screen>
  );
}

