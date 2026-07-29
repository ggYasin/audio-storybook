"use client";

import { clsx } from "clsx";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, RotateCw } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import { APP_VERSION } from "@/lib/app-meta";
import { toFa } from "@/lib/persian";
import { t } from "@/lib/strings";

export type AppOrientation = "portrait" | "landscape";

async function lockScreenOrientation(orientation: AppOrientation) {
  const lockable = window.screen.orientation as ScreenOrientation & {
    lock?: (value: "portrait-primary" | "landscape-primary") => Promise<void>;
  };
  if (!lockable?.lock) return;
  try {
    await lockable.lock(
      orientation === "portrait" ? "portrait-primary" : "landscape-primary",
    );
  } catch {
    // Browsers often restrict locking to installed/fullscreen apps. The explicit layout state
    // still remains stable and never follows the physical orientation event.
  }
}

/**
 * Screen — the adaptive application canvas. It fills phones and tablets, then settles into a
 * generous reading/studio width on large desktop displays. Mode-specific classes expose useful
 * layout variables to Header, Content and BottomBar without making route components care about
 * device breakpoints.
 */
export function Screen({
  children,
  mode = "child",
  className,
  orientation,
  onOrientationChange,
  showOrientationControl,
}: {
  children: ReactNode;
  mode?: "child" | "parent" | "dark";
  className?: string;
  orientation?: AppOrientation;
  onOrientationChange?: (orientation: AppOrientation) => void;
  showOrientationControl?: boolean;
}) {
  const [internalOrientation, setInternalOrientation] =
    useState<AppOrientation>("portrait");
  const effectiveOrientation =
    mode === "parent" ? "portrait" : (orientation ?? internalOrientation);
  const controlVisible = showOrientationControl ?? mode !== "parent";

  useEffect(() => {
    if (mode === "parent") {
      void lockScreenOrientation("portrait");
      return;
    }
    const saved = window.localStorage.getItem("qeseh-kid-orientation");
    if (saved === "portrait" || saved === "landscape") {
      setInternalOrientation(saved);
      onOrientationChange?.(saved);
      void lockScreenOrientation(saved);
    } else {
      void lockScreenOrientation("portrait");
    }
  }, [mode, onOrientationChange]);

  const rotate = () => {
    const next = effectiveOrientation === "portrait" ? "landscape" : "portrait";
    setInternalOrientation(next);
    onOrientationChange?.(next);
    window.localStorage.setItem("qeseh-kid-orientation", next);
    void lockScreenOrientation(next);
  };

  const bg =
    mode === "parent" ? "bg-cream-parent" : mode === "dark" ? "bg-night" : "bg-cream";
  return (
    <div className={clsx("app-viewport", `app-viewport--${mode}`)}>
      <div
        data-orientation={effectiveOrientation}
        className={clsx(
          "app-screen",
          `app-screen--${mode}`,
          bg,
          mode === "dark" ? "text-white" : "text-ink",
          className,
        )}
      >
        {children}
        {mode === "parent" && (
          <a
            href="/parent/settings#app-changelog"
            aria-label={`${t.versionLabel} ${toFa(APP_VERSION)}؛ ${t.changeLog}`}
            className="parent-version-badge fa-num"
          >
            {t.versionLabel} {toFa(APP_VERSION)}
          </a>
        )}
        {controlVisible && (
          <button
            type="button"
            onClick={rotate}
            aria-label={
              effectiveOrientation === "portrait"
                ? "چرخاندن نمای کودک به افقی"
                : "چرخاندن نمای کودک به عمودی"
            }
            title="چرخاندن نما"
            className={clsx(
              "orientation-toggle grid h-12 w-12 place-items-center rounded-full shadow-lg backdrop-blur-md transition-transform active:scale-95",
              mode === "dark"
                ? "border border-white/15 bg-black/45 text-white"
                : "border border-hairline bg-surface/90 text-accent-2",
            )}
          >
            <RotateCw
              className={clsx(
                "h-5 w-5 transition-transform",
                effectiveOrientation === "landscape" && "rotate-90",
              )}
            />
          </button>
        )}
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
      type="button"
      onClick={handle}
      aria-label="بازگشت"
      className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-surface text-ink shadow-soft transition-transform active:scale-95 motion-reduce:transition-none"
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
        "screen-header flex items-center gap-3",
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
      aria-busy={loading || undefined}
      className={clsx(
        "hcta flex min-h-[52px] w-full items-center justify-center gap-2 rounded-pill px-5 py-3 text-[17px] font-bold transition-transform disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none",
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
      type="button"
      onClick={onClick}
      className={clsx(
        "flex min-h-[52px] w-full items-center justify-center gap-2 rounded-pill border-2 border-field-border bg-surface px-5 py-3 text-[17px] font-bold text-ink transition-transform active:scale-[0.99] motion-reduce:transition-none",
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
      type="button"
      onClick={onClick}
      className={clsx(
        "min-h-12 rounded-pill px-4 py-2 text-[13px] font-bold transition-transform active:scale-95 motion-reduce:transition-none",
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
      onKeyDown={
        onClick
          ? (event: KeyboardEvent<HTMLDivElement>) => {
              if (event.target !== event.currentTarget) return;
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      className={clsx(
        "flex min-h-12 items-center gap-3 rounded-card bg-surface p-3 shadow-soft",
        onClick &&
          "cursor-pointer transition-transform active:scale-[0.995] motion-reduce:transition-none",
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
    <main className={clsx("screen-content no-scrollbar flex-1 overflow-y-auto", className)}>
      {children}
    </main>
  );
}

/** Bottom action bar pinned under the content. */
export function BottomBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <footer className={clsx("screen-bottom-bar", className)}>
      {children}
    </footer>
  );
}
