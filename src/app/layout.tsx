import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { ServiceWorkerRegistrar } from "@/components/ServiceWorkerRegistrar";
import { OfflineBanner } from "@/components/OfflineBanner";
import { t } from "@/lib/strings";

export const metadata: Metadata = {
  title: t.appTitle,
  description: "کتاب‌های صوتی خانوادگی برای کودکان",
  applicationName: t.appTitle,
  appleWebApp: { capable: true, title: t.appTitle, statusBarStyle: "default" },
  other: {
    "apple-mobile-web-app-capable": "yes",
    "mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#FCF6EC",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // dir=rtl + lang=fa at the root: the entire UI is right-to-left (requirements.md §6).
  return (
    <html lang="fa" dir="rtl">
      <body>
        <Providers>
          <ServiceWorkerRegistrar />
          <OfflineBanner />
          {children}
        </Providers>
      </body>
    </html>
  );
}

