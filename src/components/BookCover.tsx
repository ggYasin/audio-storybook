"use client";

import { coverGradient } from "@/lib/themes";

/** A standing book cover: spine-lit gradient (or cover photo) with the title at its foot. */
export function BookCover({
  id,
  name,
  coverUrl,
  width = 62,
  height = 104,
  onClick,
}: {
  id: string;
  name: string;
  coverUrl?: string | null;
  width?: number;
  height?: number;
  onClick?: () => void;
}) {
  return (
    <button onClick={onClick} className="shrink-0 active:scale-[0.96]" style={{ width }}>
      <div
        className="relative overflow-hidden rounded-[10px] shadow-card"
        style={{
          width,
          height,
          backgroundImage: coverUrl ? undefined : coverGradient(id),
        }}
      >
        {coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={coverUrl} alt={name} className="absolute inset-0 h-full w-full object-cover" />
        )}
        {/* spine highlight on the right edge (RTL: spine at start) */}
        <div className="absolute inset-y-0 right-0 w-1.5 bg-white/25" />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/55 to-transparent p-1.5 pt-4">
          <span className="line-clamp-2 text-center text-[10px] font-bold leading-tight text-white">
            {name}
          </span>
        </div>
      </div>
    </button>
  );
}
