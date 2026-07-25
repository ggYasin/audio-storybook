"use client";

import { clsx } from "clsx";
import { Check } from "lucide-react";
import { Num } from "./forms";

/** Compact progress rail; the simplified reading flow uses three meaningful stages. */
export function StepRail({ total, current }: { total: number; current: number }) {
  return (
    <div
      className="mx-auto flex w-full max-w-xl items-center justify-center gap-1 px-4 py-3 sm:gap-2 sm:py-4"
      role="progressbar"
      aria-valuemin={1}
      aria-valuemax={total}
      aria-valuenow={current}
      aria-label={`گام ${current} از ${total}`}
    >
      {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
        const done = n < current;
        const active = n === current;
        return (
          <div key={n} className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <div
              className={clsx(
                "grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-bold transition sm:h-9 sm:w-9",
                done && "bg-accent-2 text-white",
                active && "bg-accent-2 text-white ring-4 ring-accent/30",
                !done && !active && "bg-fill-3 text-muted",
              )}
            >
              {done ? <Check className="h-4 w-4" /> : <Num>{n}</Num>}
            </div>
            {n < total && (
              <div
                className={clsx(
                  "h-1 w-8 rounded-full sm:w-14 md:w-20",
                  n < current ? "bg-accent-2" : "bg-fill-3",
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
