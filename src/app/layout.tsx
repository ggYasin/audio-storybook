import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { ServiceWorkerRegistrar } from "@/components/ServiceWorkerRegistrar";
import { t } from "@/lib/strings";

export const metadata: Metadata = {
  title: t.appTitle,
  description: "کتاب‌های صوتی خانوادگی برای کودکان",
  applicationName: t.appTitle,
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: { capable: true, title: t.appTitle, statusBarStyle: "default" },
  other: {
    "apple-mobile-web-app-capable": "yes",
    "mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // An installed app does not zoom like a web page. This deliberately trades browser zoom away
  // for app feel; the UI is built at accessible sizes rather than relying on the reader zooming.
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  // Let the on-screen keyboard resize the layout instead of sliding it out of view.
  interactiveWidget: "resizes-content",
  themeColor: "#FCF6EC",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // dir=rtl + lang=fa at the root: the entire UI is right-to-left (requirements.md §6).
  return (
    <html lang="fa" dir="rtl">
      <body>
        <Providers>
          <ServiceWorkerRegistrar />
          {children}
        </Providers>
      </body>
    </html>
  );
}
