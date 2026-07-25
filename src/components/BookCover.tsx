"use client";

import { clsx } from "clsx";
import { coverGradient } from "@/lib/themes";

/** A standing book cover: spine-lit gradient (or cover photo) with the title at its foot. */
export function BookCover({
  id,
  name,
  coverUrl,
  width = 62,
  height = 104,
  onClick,
  fluid = false,
  className,
  coverClassName,
}: {
  id: string;
  name: string;
  coverUrl?: string | null;
  width?: number;
  height?: number;
  onClick?: () => void;
  fluid?: boolean;
  className?: string;
  coverClassName?: string;
}) {
  const cover = (
    <>
      <div
        className={clsx(
          "relative overflow-hidden rounded-[10px] shadow-card",
          fluid && "w-full",
          coverClassName,
        )}
        style={{
          width: fluid ? undefined : width,
          height: fluid ? undefined : height,
          aspectRatio: fluid ? `${width} / ${height}` : undefined,
          backgroundImage: coverUrl ? undefined : coverGradient(id),
        }}
      >
        {coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={coverUrl} alt={name} className="absolute inset-0 h-full w-full object-cover" />
        )}
        {/* spine highlight on the right edge (RTL: spine at start) */}
        <div className="absolute inset-y-0 right-0 w-[7%] bg-white/20" aria-hidden="true" />
        <div
          className="absolute left-[10%] top-[7%] h-[18%] w-[42%] rotate-[-12deg] rounded-full bg-white/10 blur-sm"
          aria-hidden="true"
        />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/25 to-transparent p-[8%] pt-[30%]">
          <span
            className={clsx(
              "line-clamp-2 text-center font-bold leading-tight text-white",
              fluid ? "text-[clamp(0.72rem,1.8vw,1rem)]" : "text-[10px]",
            )}
          >
            {name}
          </span>
        </div>
      </div>
    </>
  );

  if (!onClick) {
    return (
      <div className={clsx("shrink-0", fluid && "w-full", className)} style={fluid ? undefined : { width }}>
        {cover}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={name}
      className={clsx(
        "shrink-0 text-right transition-transform active:scale-[0.96]",
        fluid && "w-full",
        className,
      )}
      style={fluid ? undefined : { width }}
    >
      {cover}
    </button>
  );
}
