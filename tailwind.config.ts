import type { Config } from "tailwindcss";

/**
 * Design tokens seeded from docs/design.md §2 (color) and §3 (type).
 * Tailwind v4 loads this file through the explicit `@config` directive in globals.css.
 * Colors remain CSS variables so components use semantic names rather than scattered hex values.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        cream: "var(--color-bg-child)",
        "cream-parent": "var(--color-bg-parent)",
        night: "var(--color-dark-surface)",
        bezel: "var(--color-bezel)",
        ink: "var(--color-ink)",
        "ink-strong": "var(--color-ink-strong)",
        muted: "var(--color-muted)",
        "muted-2": "var(--color-muted-2)",
        surface: "var(--color-surface)",
        accent: "var(--color-accent)",
        "accent-2": "var(--color-accent-2)",
        "accent-border": "var(--color-accent-border)",
        fill: "var(--color-fill)",
        "fill-2": "var(--color-fill-2)",
        "fill-3": "var(--color-fill-3)",
        "field-border": "var(--color-field-border)",
        hairline: "var(--color-hairline)",
        "tag-bg": "var(--color-tag-bg)",
        "tag-text": "var(--color-tag-text)",
        "danger-bg": "var(--color-danger-bg)",
        "danger-text": "var(--color-danger-text)",
        focus: "var(--color-focus)",
      },
      fontFamily: {
        sans: ["var(--font-body)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-body)", "sans-serif"],
      },
      borderRadius: {
        card: "22px",
        tile: "26px",
        pill: "999px",
      },
      boxShadow: {
        card: "0 8px 24px -12px rgba(70,59,49,0.28)",
        soft: "0 4px 14px -6px rgba(70,59,49,0.22)",
        cta: "0 10px 24px -8px rgba(239,154,69,0.55)",
        sheet: "0 -12px 40px -12px rgba(43,39,64,0.35)",
        dialog: "0 24px 70px -24px rgba(43,39,64,0.45)",
      },
      keyframes: {
        "sheet-up": {
          from: { transform: "translateY(100%)" },
          to: { transform: "translateY(0)" },
        },
        "fade-in": {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        "pop-in": {
          from: { opacity: "0", transform: "scale(0.94)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        "rec-pulse": {
          "0%, 100%": { opacity: "1", transform: "scale(1)" },
          "50%": { opacity: "0.45", transform: "scale(0.82)" },
        },
      },
      animation: {
        "sheet-up": "sheet-up 0.28s cubic-bezier(0.22,1,0.36,1)",
        "fade-in": "fade-in 0.2s ease-out",
        "pop-in": "pop-in 0.24s cubic-bezier(0.22,1,0.36,1)",
        "rec-pulse": "rec-pulse 1.1s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};

export default config;
