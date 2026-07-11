"use client";

import { clsx } from "clsx";
import { toFa } from "@/lib/persian";
import type { InputHTMLAttributes, TextareaHTMLAttributes } from "react";

/** Renders any content with ASCII digits converted to Persian numerals (presentation only). */
export function Num({ children, className }: { children: string | number; className?: string }) {
  return <span className={clsx("fa-num", className)}>{toFa(children)}</span>;
}

export function FieldLabel({ children }: { children: React.ReactNode }) {
  return <label className="mb-1.5 block text-[14px] font-bold text-muted-2">{children}</label>;
}

export function TextField({
  label,
  className,
  ...props
}: { label?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      {label && <FieldLabel>{label}</FieldLabel>}
      <input
        {...props}
        className={clsx(
          "h-[50px] w-full rounded-[16px] border-2 border-field-border bg-cream/40 px-4 text-[16px] text-ink outline-none placeholder:text-muted focus:border-accent",
          className,
        )}
      />
    </div>
  );
}

export function TextArea({
  label,
  className,
  ...props
}: { label?: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <div>
      {label && <FieldLabel>{label}</FieldLabel>}
      <textarea
        {...props}
        className={clsx(
          "min-h-[96px] w-full resize-none rounded-[16px] border-2 border-field-border bg-cream/40 px-4 py-3 text-[16px] text-ink outline-none placeholder:text-muted focus:border-accent",
          className,
        )}
      />
    </div>
  );
}

/** Inline error / info banner in Persian. */
export function Banner({
  children,
  tone = "error",
}: {
  children: React.ReactNode;
  tone?: "error" | "info";
}) {
  return (
    <div
      className={clsx(
        "rounded-[14px] px-4 py-3 text-[14px] font-medium",
        tone === "error" ? "bg-danger-bg text-danger-text" : "bg-fill-2 text-tag-text",
      )}
    >
      {children}
    </div>
  );
}
