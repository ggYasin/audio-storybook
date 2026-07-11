"use client";

import { useRef, useState } from "react";
import { clsx } from "clsx";
import { Plus, X } from "lucide-react";
import { Num } from "./forms";
import type { PageDTO } from "@/lib/types";

/**
 * 3-column page grid where page ۱ is top-right (matches the child's RTL reading order).
 * Long-press a page to pick it up, then drag over another cell to reorder. Works with touch and
 * mouse via pointer events. An «＋» add-cell sits at the end. Tapping a page's × removes it.
 */
export function SortablePageGrid({
  pages,
  onReorder,
  onAdd,
  onDelete,
}: {
  pages: PageDTO[];
  onReorder: (orderedIds: string[]) => void;
  onAdd: () => void;
  onDelete: (pageId: string) => void;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [order, setOrder] = useState<string[]>(pages.map((p) => p.id));
  const [dragId, setDragId] = useState<string | null>(null);
  const longPressTimer = useRef<number | null>(null);

  // Keep local order in sync when the pages prop changes (add/delete/refetch).
  const propIds = pages.map((p) => p.id).join(",");
  const lastPropIds = useRef(propIds);
  if (propIds !== lastPropIds.current && dragId === null) {
    lastPropIds.current = propIds;
    if (order.join(",") !== propIds) setOrder(pages.map((p) => p.id));
  }

  const pageById = new Map(pages.map((p) => [p.id, p]));
  const ordered = order.map((id) => pageById.get(id)).filter(Boolean) as PageDTO[];

  const indexAtPoint = (x: number, y: number): number | null => {
    const grid = gridRef.current;
    if (!grid) return null;
    const cells = Array.from(grid.querySelectorAll("[data-page-cell]")) as HTMLElement[];
    for (let i = 0; i < cells.length; i++) {
      const r = cells[i].getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return i;
    }
    return null;
  };

  const startDrag = (id: string) => {
    longPressTimer.current = window.setTimeout(() => {
      setDragId(id);
      if (navigator.vibrate) navigator.vibrate(15);
    }, 220);
  };
  const cancelLongPress = () => {
    if (longPressTimer.current) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragId) return;
    e.preventDefault();
    const overIdx = indexAtPoint(e.clientX, e.clientY);
    if (overIdx === null) return;
    const fromIdx = order.indexOf(dragId);
    if (fromIdx === overIdx || fromIdx < 0) return;
    const next = order.slice();
    next.splice(fromIdx, 1);
    next.splice(overIdx, 0, dragId);
    setOrder(next);
  };

  const endDrag = () => {
    cancelLongPress();
    if (dragId) {
      setDragId(null);
      if (order.join(",") !== pages.map((p) => p.id).join(",")) onReorder(order);
    }
  };

  return (
    <div
      ref={gridRef}
      className="grid grid-cols-3 gap-3 touch-none"
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      {ordered.map((page, i) => (
        <div
          key={page.id}
          data-page-cell
          onPointerDown={() => startDrag(page.id)}
          onPointerUp={cancelLongPress}
          className={clsx(
            "relative aspect-[3/4] overflow-hidden rounded-[14px] bg-fill-2 shadow-soft transition",
            dragId === page.id && "scale-105 opacity-80 ring-2 ring-accent-2",
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={page.imageUrl} alt="" className="h-full w-full object-cover" draggable={false} />
          <span className="fa-num absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/55 text-[12px] font-bold text-white">
            <Num>{i + 1}</Num>
          </span>
          <button
            onClick={() => onDelete(page.id)}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label="حذف صفحه"
            className="absolute left-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-danger-text text-white active:scale-90"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}

      {/* dashed add-cell */}
      <button
        onClick={onAdd}
        className="grid aspect-[3/4] place-items-center rounded-[14px] border-2 border-dashed border-field-border text-accent-2 active:scale-95"
        aria-label="افزودن صفحه"
      >
        <Plus className="h-7 w-7" />
      </button>
    </div>
  );
}
