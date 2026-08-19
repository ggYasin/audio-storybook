"use client";

import { useState, type FormEvent } from "react";
import { Building2, KeyRound, LogOut, User } from "lucide-react";
import { Screen, Content, Header, BackButton } from "@/components/ui";
import { ConfirmDialog } from "@/components/overlays";
import { apiJson } from "@/lib/client";
import { clearPrivateOfflineData } from "@/lib/offlineStore";
import { t } from "@/lib/strings";
import { Banner, TextField } from "@/components/forms";
import { APP_CHANGELOG, APP_VERSION } from "@/lib/app-meta";
import { toFa } from "@/lib/persian";
import { WorkspaceSwitcher, useAuthState } from "@/components/WorkspaceSwitcher";

/** B8 · Settings. Account/sign-out rows; app version pinned at the bottom. */
export default function SettingsPage() {
  const auth = useAuthState();
  const [confirm, setConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState(false);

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

  const submitPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError("");
    setPasswordSuccess(false);
    setLoading(true);
    try {
      await apiJson("/api/auth/password", "PATCH", {
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordSuccess(true);
      setShowPasswordForm(false);
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : "تغییر رمز عبور انجام نشد.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen mode="parent" className="max-w-none!">
      <Header title={t.settings} back={<BackButton href="/parent" />} bordered />
      <Content className="mx-auto flex w-full max-w-[880px] flex-col pb-10">
        <p className="mb-4 mt-2 text-[14px] leading-7 text-muted-2">تنظیمات حساب والدین و دسترسی امن به کتابخانه.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex min-h-24 items-center gap-3 rounded-[22px] bg-surface p-4 shadow-soft">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-fill-2 text-muted-2">
              <User className="h-5 w-5" />
            </span>
            <span className="flex-1">
              <span className="block text-[16px] font-bold text-ink">{t.account}</span>
              <span className="mt-1 block text-[13px] text-muted-2">حساب والدین</span>
            </span>
          </div>

          {auth.data?.capabilities.changePassword ? (
            <button
              type="button"
              onClick={() => {
                setShowPasswordForm((visible) => !visible);
                setPasswordError("");
                setPasswordSuccess(false);
              }}
              aria-expanded={showPasswordForm}
              className="flex min-h-24 items-center gap-3 rounded-[22px] bg-surface p-4 text-right shadow-soft transition hover:-translate-y-0.5 active:scale-[0.99]"
            >
              <span className="grid h-10 w-10 place-items-center rounded-full bg-fill-2 text-tag-text">
                <KeyRound className="h-5 w-5" />
              </span>
              <span className="flex-1 text-[16px] font-bold text-ink">{t.changePassword}</span>
            </button>
          ) : null}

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

        <section className="mt-5 rounded-[22px] bg-surface p-5 shadow-soft" aria-labelledby="workspace-settings-title">
          <div className="mb-4 flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-full bg-orange-100 text-orange-800">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 id="workspace-settings-title" className="text-[18px] font-bold text-ink">
                فضای کاری
              </h2>
              <p className="mt-1 text-[13px] text-muted-2">
                حساب و کتابخانهٔ فعال را ببینید یا با پاک‌سازی امن داده‌های محلی جابه‌جا شوید.
              </p>
            </div>
          </div>
          <WorkspaceSwitcher compact />
        </section>

        {passwordSuccess && <Banner tone="info" className="mt-4">{t.passwordChanged}</Banner>}

        {showPasswordForm && auth.data?.capabilities.changePassword && (
          <form onSubmit={submitPassword} className="mt-4 grid gap-4 rounded-[22px] bg-surface p-5 shadow-soft sm:max-w-xl">
            <div>
              <h2 className="text-[18px] font-bold text-ink">{t.changePassword}</h2>
              <p className="mt-1 text-[13px] leading-6 text-muted-2">{t.passwordHint}</p>
            </div>
            <TextField
              label={t.currentPassword}
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
            <TextField
              label={t.newPassword}
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              minLength={12}
              required
            />
            <TextField
              label={t.confirmNewPassword}
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              minLength={12}
              required
            />
            {passwordError && <Banner>{passwordError}</Banner>}
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={loading} className="hcta min-h-[48px] rounded-pill px-5 text-[15px] font-bold disabled:opacity-60">
                {loading ? "در حال ذخیره…" : t.changePassword}
              </button>
              <button type="button" onClick={() => setShowPasswordForm(false)} className="min-h-[48px] rounded-pill px-5 text-[15px] font-bold text-muted-2">
                انصراف
              </button>
            </div>
          </form>
        )}

        <section
          id="app-changelog"
          aria-labelledby="app-changelog-title"
          className="mt-6 scroll-mt-4 rounded-[22px] bg-surface p-5 shadow-soft"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="app-changelog-title" className="text-[18px] font-bold text-ink">
                {t.changeLog}
              </h2>
              <p className="fa-num mt-1 text-[13px] font-bold text-muted-2">
                {t.versionLabel} {toFa(APP_VERSION)}
              </p>
            </div>
            <span className="rounded-full bg-fill-2 px-3 py-1 text-[12px] font-bold text-tag-text">
              آخرین به‌روزرسانی
            </span>
          </div>

          <div className="mt-5 grid gap-5">
            {APP_CHANGELOG.map((release, index) => (
              <article
                key={release.version}
                className={index === 0 ? undefined : "border-t border-hairline pt-5"}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-[15px] font-bold text-ink">{release.title}</h3>
                  <p className="fa-num text-[12px] text-muted-2">
                    {t.versionLabel} {toFa(release.version)} · {release.date}
                  </p>
                </div>
                <ul className="mt-3 grid gap-2 text-[13px] leading-6 text-muted-2">
                  {release.changes.map((change) => (
                    <li key={change} className="flex gap-2">
                      <span className="mt-[0.6rem] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                      <span>{change}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>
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
