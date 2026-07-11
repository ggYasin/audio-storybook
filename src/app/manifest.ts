import type { MetadataRoute } from "next";

/** Installable mobile web app manifest (RTL, Persian). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "قصه‌ها",
    short_name: "قصه‌ها",
    description: "کتاب‌های صوتی خانوادگی برای کودکان",
    lang: "fa",
    dir: "rtl",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#FCF6EC",
    theme_color: "#FCF6EC",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
