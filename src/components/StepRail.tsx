"use client";

import { clsx } from "clsx";
import { Check } from "lucide-react";
import { Num } from "./forms";

/** Step-dot rail running RTL (step ۱ rightmost). Done = filled/checked, current = orange. */
export function StepRail({ total, current }: { total: number; current: number }) {
  return (
    <div className="flex items-center justify-center gap-2 py-3">
      {Array.from({ length: total }, (_, i) => i + 1).map((n) => {
        const done = n < current;
        const active = n === current;
        return (
          <div key={n} className="flex items-center gap-2">
            <div
              className={clsx(
                "grid h-7 w-7 place-items-center rounded-full text-[13px] font-bold transition",
                done && "bg-accent-2 text-white",
                active && "bg-accent-2 text-white ring-4 ring-accent/30",
                !done && !active && "bg-fill-3 text-muted",
              )}
            >
              {done ? <Check className="h-4 w-4" /> : <Num>{n}</Num>}
            </div>
            {n < total && <div className={clsx("h-0.5 w-4 rounded", n < current ? "bg-accent-2" : "bg-fill-3")} />}
          </div>
        );
      })}
    </div>
  );
}
