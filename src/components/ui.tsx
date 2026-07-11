"use client";

import { clsx } from "clsx";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Screen — the mobile app canvas. A centered max-width column that fills the viewport height,
 * painted with the mode's cream background (child vs parent, design.md §2). No fake hardware
 * bezel/status bar: on a real phone the device provides those; on desktop this reads as a
 * centered phone-width column against the neutral backdrop.
 */
export function Screen({
  children,
  mode = "child",
  className,
}: {
  children: ReactNode;
  mode?: "child" | "parent" | "dark";
  className?: string;
}) {
  const bg =
    mode === "parent" ? "bg-cream-parent" : mode === "dark" ? "bg-night" : "bg-cream";
  return (
    <div className="flex min-h-[100dvh] justify-center">
      <div
        className={clsx(
          "relative flex w-full max-w-[480px] flex-col",
          bg,
          mode === "dark" ? "text-white" : "text-ink",
          className,
        )}
        style={{
          minHeight: "100dvh",
          paddingTop: "env(safe-area-inset-top)",
          paddingBottom: "env(safe-area-inset-bottom)",
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Circular mirrored back button (→ points right in RTL, design.md §5.0). */
export function BackButton({ onClick, href }: { onClick?: () => void; href?: string }) {
  const router = useRouter();
  const handle = () => {
    if (onClick) onClick();
    else if (href) router.push(href);
    else router.back();
  };
  return (
    <button
      onClick={handle}
      aria-label="بازگشت"
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface text-ink shadow-soft active:scale-95"
    >
      <ArrowRight className="h-5 w-5" />
    </button>
  );
}

/**
 * Header row: [back?] [title ......] [action?]. In RTL the title sits at the right (start),
 * the action at the left (end). `bordered` adds the parent-mode hairline underline.
 */
export function Header({
  title,
  back,
  action,
  bordered = false,
  display = false,
}: {
  title: ReactNode;
  back?: ReactNode;
  action?: ReactNode;
  bordered?: boolean;
  display?: boolean;
}) {
  return (
    <header
      className={clsx(
        "flex items-center gap-3 px-4 pb-3 pt-4",
        bordered && "border-b border-hairline",
      )}
    >
      {back}
      <h1
        className={clsx(
          "min-w-0 flex-1 truncate text-[22px] font-bold leading-tight",
          display && "font-display",
        )}
      >
        {title}
      </h1>
      {action}
    </header>
  );
}

/** Full-width warm-orange gradient CTA. */
export function CTAButton({
  children,
  onClick,
  type = "button",
  disabled,
  loading,
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  type?: "button" | "submit";
  disabled?: boolean;
  loading?: boolean;
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={clsx(
        "hcta flex h-[52px] w-full items-center justify-center gap-2 rounded-pill text-[17px] font-bold disabled:opacity-60",
        className,
      )}
    >
      {loading && <Loader2 className="h-5 w-5 animate-spin" />}
      {children}
    </button>
  );
}

/** Secondary (outline) button. */
export function SecondaryButton({
  children,
  onClick,
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        "flex h-[52px] w-full items-center justify-center gap-2 rounded-pill border-2 border-field-border bg-surface text-[17px] font-bold text-ink active:scale-[0.99]",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Small pill tag-button (ویرایش / حذف). */
export function TagButton({
  children,
  onClick,
  danger = false,
}: {
  children: ReactNode;
  onClick?: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        "rounded-pill px-3 py-1.5 text-[13px] font-bold active:scale-95",
        danger ? "bg-danger-bg text-danger-text" : "bg-tag-bg text-tag-text",
      )}
    >
      {children}
    </button>
  );
}

/** Round avatar with a fallback initial. */
export function Avatar({
  src,
  name,
  size = 56,
  ring = false,
}: {
  src?: string | null;
  name: string;
  size?: number;
  ring?: boolean;
}) {
  return (
    <div
      className={clsx(
        "grid shrink-0 place-items-center overflow-hidden rounded-full bg-fill-2 font-display text-ink",
        ring && "ring-2 ring-accent-2 ring-offset-2 ring-offset-transparent",
      )}
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} className="h-full w-full object-cover" />
      ) : (
        <span>{name.trim().charAt(0) || "؟"}</span>
      )}
    </div>
  );
}

/** Centered full-screen spinner. */
export function Loading() {
  return (
    <div className="grid flex-1 place-items-center py-20 text-muted">
      <Loader2 className="h-8 w-8 animate-spin" />
    </div>
  );
}

/** A generic list row card (.prow) used across parent lists. */
export function Row({
  children,
  onClick,
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <div
      onClick={onClick}
      className={clsx(
        "flex items-center gap-3 rounded-card bg-surface p-3 shadow-soft",
        onClick && "cursor-pointer active:scale-[0.995]",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Scrollable content region that grows to fill the screen. */
export function Content({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <main className={clsx("no-scrollbar flex-1 overflow-y-auto px-4 pb-6", className)}>
      {children}
    </main>
  );
}

/** Bottom action bar pinned under the content. */
export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div
      className="px-4 pb-4 pt-2"
      style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
    >
      {children}
    </div>
  );
}
