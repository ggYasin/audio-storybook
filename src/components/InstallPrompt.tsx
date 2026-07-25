"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Download, X, Share } from "lucide-react";
import { BottomSheet } from "./overlays";
import { CTAButton } from "./ui";
import { t } from "@/lib/strings";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallPrompt() {
  const pathname = usePathname();
  const isParentArea = pathname.startsWith("/parent");
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIOSModal, setShowIOSModal] = useState<boolean>(false);
  const [dismissed, setDismissed] = useState<boolean>(false);
  const [isIOS, setIsIOS] = useState<boolean>(false);

  useEffect(() => {
    // Installation is a parent preference, never an interruption in the child's story flow.
    if (!isParentArea) return;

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
    const iosDevice =
      (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) &&
      !(window as unknown as { MSStream?: unknown }).MSStream;
    setIsIOS(iosDevice);

    return () => {
      window.removeEventListener("beforeinstallprompt", handlePrompt);
    };
  }, [isParentArea]);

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

  if (!isParentArea || dismissed || (!deferredPrompt && !isIOS)) return null;

  return (
    <>
      <aside
        className="fixed inset-x-4 z-40 animate-sheet-up"
        style={{ bottom: "max(1rem, env(safe-area-inset-bottom))" }}
        aria-label={t.installApp}
      >
        <div className="mx-auto flex max-w-xl items-center justify-between gap-3 rounded-card border border-hairline bg-surface/95 p-3 shadow-card backdrop-blur-md sm:p-4">
          <div className="flex items-center gap-3 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/icon-192.png" alt={t.appTitle} className="h-12 w-12 rounded-2xl shrink-0 shadow-soft" />
            <div className="min-w-0">
              <h4 className="font-display text-[16px] font-bold text-ink truncate">{t.installApp}</h4>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleInstallClick}
              className="hcta flex min-h-12 items-center gap-1.5 rounded-pill px-4 py-2 text-[14px] font-bold shadow-cta transition-transform active:scale-95 motion-reduce:transition-none"
            >
              <Download className="h-4 w-4" />
              <span>{t.add}</span>
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="grid h-12 w-12 place-items-center rounded-full bg-fill text-muted transition-colors hover:text-ink"
              aria-label={t.cancel}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <BottomSheet
        open={showIOSModal}
        onClose={() => setShowIOSModal(false)}
        title={t.installApp}
      >
        <div className="text-center">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-fill text-accent-2">
            <Share className="h-6 w-6" />
          </div>
          <p className="mb-6 text-[14px] text-muted">{t.installIOSHint}</p>
          <CTAButton onClick={() => setShowIOSModal(false)}>{t.confirm}</CTAButton>
        </div>
      </BottomSheet>
    </>
  );
}
