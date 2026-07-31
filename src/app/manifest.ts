import type { MetadataRoute } from "next";

/** Installable phone/tablet web app manifest (RTL, Persian). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "قصه‌ها",
    short_name: "قصه‌ها",
    description: "کتاب‌های صوتی خانوادگی برای کودکان",
    lang: "fa",
    dir: "rtl",
    start_url: "/?source=pwa",
    scope: "/",
    id: "/",
    display: "standalone",
    // Auto-rotate off by default; the in-app rotate offer opts into landscape deliberately.
    orientation: "portrait",
    background_color: "#FCF6EC",
    theme_color: "#FCF6EC",
    categories: ["education", "entertainment", "kids"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
    shortcuts: [
      {
        name: "دنیای قصه‌ها",
        url: "/",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
    ],
  };
}
