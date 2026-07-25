"use client";

import { useEffect, useState } from "react";
import { Download, X, Share } from "lucide-react";
import { t } from "@/lib/strings";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIOSModal, setShowIOSModal] = useState<boolean>(false);
  const [dismissed, setDismissed] = useState<boolean>(false);
  const [isIOS, setIsIOS] = useState<boolean>(false);

  useEffect(() => {
    // Check if dismissed in localStorage
    if (localStorage.getItem("pwa_install_dismissed") === "true") {
      setDismissed(true);
      return;
    }

    // Check if already in standalone mode
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (isStandalone) {
      setDismissed(true);
      return;
    }

    const handlePrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener("beforeinstallprompt", handlePrompt);

    // iOS detection
    const iosDevice = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as unknown as { MSStream?: unknown }).MSStream;
    setIsIOS(iosDevice);

    return () => {
      window.removeEventListener("beforeinstallprompt", handlePrompt);
    };
  }, []);

  const handleInstallClick = async () => {
    if (isIOS) {
      setShowIOSModal(true);
      return;
    }
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setDeferredPrompt(null);
      setDismissed(true);
    }
  };

  const handleDismiss = () => {
    setDismissed(true);
    localStorage.setItem("pwa_install_dismissed", "true");
  };

  if (dismissed || (!deferredPrompt && !isIOS)) return null;

  return (
    <>
      <div className="fixed bottom-4 inset-x-4 z-40 animate-sheet-up">
        <div className="flex items-center justify-between gap-3 rounded-card bg-surface/95 p-4 shadow-card backdrop-blur-md border border-hairline">
          <div className="flex items-center gap-3 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/icon-192.png" alt={t.appTitle} className="h-12 w-12 rounded-2xl shrink-0 shadow-soft" />
            <div className="min-w-0">
              <h4 className="font-display text-[16px] font-bold text-ink truncate">{t.installApp}</h4>
              <p className="text-[12px] text-muted truncate">{t.installHint}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleInstallClick}
              className="hcta flex items-center gap-1.5 rounded-pill px-4 py-2 text-[14px] font-bold shadow-cta active:scale-95"
            >
              <Download className="h-4 w-4" />
              <span>{t.add}</span>
            </button>
            <button
              onClick={handleDismiss}
              className="grid h-8 w-8 place-items-center rounded-full bg-fill text-muted hover:text-ink active:scale-95"
              aria-label={t.cancel}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {showIOSModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 animate-fade-in backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-card bg-surface p-6 text-center shadow-card animate-sheet-up">
            <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-fill text-accent-2">
              <Share className="h-6 w-6" />
            </div>
            <h3 className="font-display text-xl font-bold text-ink mb-2">{t.installApp}</h3>
            <p className="text-[14px] text-muted mb-6">{t.installIOSHint}</p>
            <button
              onClick={() => setShowIOSModal(false)}
              className="hcta w-full rounded-pill py-3 text-[15px] font-bold shadow-cta active:scale-95"
            >
              {t.confirm}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
