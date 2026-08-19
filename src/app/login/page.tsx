"use client";

import { useState } from "react";
import { BookOpenText } from "lucide-react";
import { Screen, Content, CTAButton } from "@/components/ui";
import { TextField, Banner } from "@/components/forms";
import { apiJson } from "@/lib/client";
import { clearPrivateOfflineData } from "@/lib/offlineStore";
import { t } from "@/lib/strings";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      // A browser may previously have belonged to another tenant or a revoked session. Clear the
      // private offline package before establishing a new security context.
      await clearPrivateOfflineData();
      const result = await apiJson<{ redirectTo?: string }>("/api/auth/login", "POST", {
        username,
        password,
      });
      const redirectTo = result.redirectTo?.startsWith("/") ? result.redirectTo : "/";
      window.location.replace(redirectTo);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.signInError);
      setLoading(false);
    }
  };

  return (
    <Screen mode="parent">
      <Content className="grid place-items-center">
        <form onSubmit={submit} className="w-full max-w-[360px]">
          <div className="mb-8 text-center">
            <div className="mx-auto mb-4 grid h-20 w-20 place-items-center rounded-[26px] bg-surface text-accent-2 shadow-card">
              <BookOpenText className="h-10 w-10" />
            </div>
            <h1 className="font-display text-3xl font-extrabold text-ink">{t.appTitle}</h1>
            <p className="mt-2 text-[15px] text-muted-2">{t.signInPrompt}</p>
          </div>

          <div className="flex flex-col gap-3">
            <TextField
              label={t.username}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              inputMode="text"
            />
            <TextField
              label={t.password}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
            {error && <Banner>{error}</Banner>}
            <CTAButton type="submit" loading={loading} className="mt-2">
              {t.signIn}
            </CTAButton>
          </div>
        </form>
      </Content>
    </Screen>
  );
}
