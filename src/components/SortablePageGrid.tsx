"use client";

import { useEffect, useRef, useState } from "react";
import { clsx } from "clsx";
import { ChevronLeft, ChevronRight, GripVertical, Plus, X } from "lucide-react";
import { Num } from "./forms";
import { toFa } from "@/lib/persian";
import { t } from "@/lib/strings";
import type { PageDTO } from "@/lib/types";

/**
 * Responsive RTL page grid. Drag from the large grip on touch/mouse, use arrow keys while the
 * grip is focused, or use the visible previous/next buttons. Destructive removal is confirmed
 * inside the card.
 */
export function SortablePageGrid({
  pages,
  onReorder,
  onAdd,
  onDelete,
}: {
  pages: PageDTO[];
  onReorder: (orderedIds: string[]) => Promise<void>;
  onAdd: () => void;
  onDelete: (pageId: string) => void;
}) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [order, setOrder] = useState<string[]>(pages.map((p) => p.id));
  const orderRef = useRef(order);
  const [dragId, setDragId] = useState<string | null>(null);
  const dragIdRef = useRef<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [reordering, setReordering] = useState(false);
  const reorderingRef = useRef(false);

  const propIds = pages.map((p) => p.id).join(",");
  useEffect(() => {
    if (dragIdRef.current) return;
    const next = pages.map((p) => p.id);
    if (orderRef.current.join(",") !== next.join(",")) {
      orderRef.current = next;
      setOrder(next);
    }
  }, [pages, propIds]);

  const pageById = new Map(pages.map((p) => [p.id, p]));
  const ordered = order.map((id) => pageById.get(id)).filter(Boolean) as PageDTO[];

  const commitLocalOrder = (next: string[]) => {
    orderRef.current = next;
    setOrder(next);
  };

  const announcePosition = (id: string, next: string[]) => {
    const pageNumber = next.indexOf(id) + 1;
    setAnnouncement(`${t.pageLabel(toFa(pageNumber))} جابه‌جا شد.`);
  };

  const persistOrder = async (next: string[]) => {
    if (reorderingRef.current) return;
    reorderingRef.current = true;
    setReordering(true);
    try {
      await onReorder(next);
    } catch {
      const persisted = pages.map((page) => page.id);
      commitLocalOrder(persisted);
    } finally {
      reorderingRef.current = false;
      setReordering(false);
    }
  };

  const moveBy = (id: string, delta: number) => {
    if (reorderingRef.current) return;
    const current = orderRef.current;
    const from = current.indexOf(id);
    const to = Math.min(current.length - 1, Math.max(0, from + delta));
    if (from < 0 || from === to) return;
    const next = current.slice();
    next.splice(from, 1);
    next.splice(to, 0, id);
    commitLocalOrder(next);
    announcePosition(id, next);
    void persistOrder(next);
  };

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

  const startDrag = (id: string, e: React.PointerEvent<HTMLButtonElement>) => {
    if (reorderingRef.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragIdRef.current = id;
    setDragId(id);
    if (navigator.vibrate) navigator.vibrate(12);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const activeId = dragIdRef.current;
    if (!activeId) return;
    e.preventDefault();
    const overIdx = indexAtPoint(e.clientX, e.clientY);
    if (overIdx === null) return;
    const current = orderRef.current;
    const fromIdx = current.indexOf(activeId);
    if (fromIdx === overIdx || fromIdx < 0) return;
    const next = current.slice();
    next.splice(fromIdx, 1);
    next.splice(overIdx, 0, activeId);
    commitLocalOrder(next);
  };

  const endDrag = () => {
    const activeId = dragIdRef.current;
    if (!activeId) return;
    dragIdRef.current = null;
    setDragId(null);
    const next = orderRef.current;
    if (next.join(",") !== pages.map((p) => p.id).join(",")) {
      announcePosition(activeId, next);
      void persistOrder(next);
    }
  };

  return (
    <>
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>
      <div
        ref={gridRef}
        className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,8.75rem),1fr))] sm:[grid-template-columns:repeat(auto-fill,minmax(min(100%,12rem),1fr))]"
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {ordered.map((page, i) => {
          const pageName = t.pageLabel(toFa(i + 1));
          const deleting = pendingDeleteId === page.id;
          return (
            <article
              key={page.id}
              data-page-cell
              className={clsx(
                "relative aspect-[3/4] overflow-hidden rounded-[16px] bg-fill-2 shadow-soft transition",
                dragId === page.id && "z-10 scale-[1.04] opacity-85 ring-2 ring-accent-2 shadow-card",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={page.imageUrl}
                alt={pageName}
                className="h-full w-full select-none object-cover"
                draggable={false}
              />

              <span className="fa-num absolute right-2 top-2 grid h-8 min-w-8 place-items-center rounded-full bg-black/60 px-1 text-[12px] font-bold text-white">
                <Num>{i + 1}</Num>
              </span>
              <button
                type="button"
                onClick={() => setPendingDeleteId(page.id)}
                aria-label={`${t.delete} ${pageName}`}
                className="absolute left-2 top-2 grid h-10 w-10 place-items-center rounded-full bg-danger-text text-white shadow-soft transition active:scale-90"
              >
                <X className="h-4.5 w-4.5" />
              </button>

              <div className="absolute inset-x-1.5 bottom-1.5 grid grid-cols-[1fr_44px_1fr] gap-1 rounded-[12px] bg-black/55 p-1 backdrop-blur-sm sm:inset-x-2 sm:bottom-2 sm:gap-1.5 sm:rounded-[14px] sm:p-1.5">
                <button
                  type="button"
                  onClick={() => moveBy(page.id, -1)}
                  disabled={i === 0 || reordering}
                  aria-label={`انتقال ${pageName} به قبل`}
                  className="grid min-h-11 min-w-0 place-items-center rounded-[9px] bg-white/90 text-ink disabled:opacity-35 sm:rounded-[10px]"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => startDrag(page.id, e)}
                  disabled={reordering}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowRight") {
                      e.preventDefault();
                      moveBy(page.id, -1);
                    } else if (e.key === "ArrowLeft") {
                      e.preventDefault();
                      moveBy(page.id, 1);
                    }
                  }}
                  aria-label={`کشیدن برای جابه‌جایی ${pageName}`}
                  className="grid h-11 w-11 min-w-0 touch-none cursor-grab place-items-center rounded-[9px] bg-accent-2 text-white active:cursor-grabbing disabled:cursor-wait disabled:opacity-55 sm:rounded-[10px]"
                >
                  <GripVertical className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => moveBy(page.id, 1)}
                  disabled={i === ordered.length - 1 || reordering}
                  aria-label={`انتقال ${pageName} به بعد`}
                  className="grid min-h-11 min-w-0 place-items-center rounded-[9px] bg-white/90 text-ink disabled:opacity-35 sm:rounded-[10px]"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
              </div>

              {deleting && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-ink/90 p-3 text-center text-white">
                  <p className="text-[13px] font-bold">این صفحه حذف شود؟</p>
                  <div className="mt-3 grid w-full grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingDeleteId(null)}
                      className="min-h-11 rounded-[11px] bg-white/15 px-2 text-[12px] font-bold"
                    >
                      {t.cancel}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingDeleteId(null);
                        onDelete(page.id);
                      }}
                      className="min-h-11 rounded-[11px] bg-danger-text px-2 text-[12px] font-bold"
                    >
                      {t.delete}
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}

        <button
          type="button"
          onClick={onAdd}
          className="grid aspect-[3/4] min-h-40 place-items-center rounded-[16px] border-2 border-dashed border-field-border bg-surface/50 text-accent-2 transition hover:bg-fill-2/40 active:scale-95"
          aria-label={`${t.add} ${t.page}`}
        >
          <span className="flex flex-col items-center gap-2">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-fill-2">
              <Plus className="h-7 w-7" />
            </span>
            <span className="text-[13px] font-bold">{t.add} {t.page}</span>
          </span>
        </button>
      </div>
    </>
  );
}
