"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { clsx } from "clsx";
import {
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  ImagePlus,
  Pencil,
  Plus,
  ScanLine,
  Trash2,
} from "lucide-react";
import { Num } from "@/components/forms";
import { ConfirmDialog } from "@/components/overlays";

export type ComposerPageItem = {
  id: string;
  kind: "IMAGE" | "BLANK";
  blankRole?: "ALIGNMENT" | "PADDING" | null;
  imageUrl: string | null;
  thumbnailUrl?: string | null;
};

export type ComposerSpread = {
  id: string;
  index: number;
  right?: ComposerPageItem;
  left?: ComposerPageItem;
  image?: ComposerPageItem;
};

type Props = {
  pageMode: "SINGLE_PAGE" | "DOUBLE_SPREAD";
  spreads: ComposerSpread[];
  busy?: boolean;
  onAdd: () => void;
  onPreview: () => void;
  onReorder: (itemOrder: string[]) => Promise<void>;
  onInsertBlank: (beforeItemId: string | null) => Promise<void>;
  onDelete: (pageId: string) => Promise<void> | void;
  onEdit?: (pageId: string) => void;
};

/**
 * Parent-facing WYSIWYG spread composer. The list is always expressed in Persian reading order:
 * right leaf, left leaf, then the next spread. Server-owned padding is visible but omitted from
 * structural order mutations.
 */
export function SpreadComposer({
  pageMode,
  spreads,
  busy = false,
  onAdd,
  onPreview,
  onReorder,
  onInsertBlank,
  onDelete,
  onEdit,
}: Props) {
  const orderedItems = useMemo(
    () =>
      pageMode === "SINGLE_PAGE"
        ? spreads.flatMap((spread) => [spread.right, spread.left]).filter(isPageItem)
        : spreads.map((spread) => spread.image).filter(isPageItem),
    [pageMode, spreads],
  );
  const mutableItems = orderedItems.filter((item) => item.blankRole !== "PADDING");
  const sourceOrder = mutableItems.map((item) => item.id);
  const sourceKey = sourceOrder.join(",");
  const [order, setOrder] = useState(sourceOrder);
  const orderRef = useRef(order);
  const dragIdRef = useRef<string | null>(null);
  const dragStartOrderRef = useRef<string[]>(sourceOrder);
  const [dragId, setDragId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<ComposerPageItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (dragIdRef.current) return;
    orderRef.current = sourceOrder;
    setOrder(sourceOrder);
    // sourceKey is deliberately the stable dependency; sourceOrder is rebuilt by render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey]);

  const itemById = new Map(mutableItems.map((item) => [item.id, item]));
  const previewOrder = order.map((id) => itemById.get(id)).filter(isPageItem);
  const withPadding =
    pageMode === "SINGLE_PAGE" && orderedItems.at(-1)?.blankRole === "PADDING"
      ? [...previewOrder, orderedItems.at(-1)!]
      : previewOrder;
  const visualSpreads = toVisualSpreads(pageMode, spreads, withPadding);
  const imageCount = orderedItems.filter((item) => item.kind === "IMAGE").length;
  const alignmentCount = orderedItems.filter((item) => item.blankRole === "ALIGNMENT").length;

  const commit = async (next: string[], movedId?: string) => {
    if (saving || next.join(",") === sourceKey) return;
    setSaving(true);
    setActionError(null);
    try {
      await onReorder(next);
      if (movedId) {
        const position = next.indexOf(movedId) + 1;
        setAnnouncement(`جای صفحه به خانهٔ ${position.toLocaleString("fa-IR")} تغییر کرد.`);
      }
    } catch {
      orderRef.current = sourceOrder;
      setOrder(sourceOrder);
      setAnnouncement("جابه‌جایی ذخیره نشد و ترتیب قبلی بازگردانده شد.");
      setActionError("جابه‌جایی ذخیره نشد. نسخهٔ تازهٔ کتاب دریافت می‌شود؛ دوباره تلاش کنید.");
    } finally {
      setSaving(false);
    }
  };

  const moveBy = (id: string, delta: number) => {
    if (saving || busy) return;
    const current = orderRef.current;
    const from = current.indexOf(id);
    const to = Math.max(0, Math.min(current.length - 1, from + delta));
    if (from < 0 || from === to) return;
    const next = current.slice();
    next.splice(from, 1);
    next.splice(to, 0, id);
    orderRef.current = next;
    setOrder(next);
    void commit(next, id);
  };

  const startDrag = (id: string, event: React.PointerEvent<HTMLButtonElement>) => {
    if (saving || busy) return;
    event.preventDefault();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Keyboard and older WebView pointer implementations can omit pointer capture.
    }
    dragStartOrderRef.current = orderRef.current.slice();
    dragIdRef.current = id;
    setDragId(id);
    navigator.vibrate?.(12);
  };

  const moveDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const activeId = dragIdRef.current;
    if (!activeId || !listRef.current) return;
    const targets = Array.from(
      listRef.current.querySelectorAll<HTMLElement>("[data-composer-item]"),
    );
    const hovered = targets.find((node) => {
      const rect = node.getBoundingClientRect();
      return (
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom
      );
    });
    const overId = hovered?.dataset.composerItem;
    if (!overId || overId === activeId) return;
    const current = orderRef.current;
    const from = current.indexOf(activeId);
    const to = current.indexOf(overId);
    if (from < 0 || to < 0 || from === to) return;
    const next = current.slice();
    next.splice(from, 1);
    next.splice(to, 0, activeId);
    orderRef.current = next;
    setOrder(next);
  };

  const endDrag = () => {
    const activeId = dragIdRef.current;
    if (!activeId) return;
    dragIdRef.current = null;
    setDragId(null);
    void commit(orderRef.current, activeId);
  };

  const cancelDrag = () => {
    if (!dragIdRef.current) return;
    dragIdRef.current = null;
    setDragId(null);
    orderRef.current = dragStartOrderRef.current;
    setOrder(dragStartOrderRef.current);
    setAnnouncement("جابه‌جایی لغو شد.");
  };

  const runBlankInsert = async (action: () => Promise<void>) => {
    if (saving || busy) return;
    setActionError(null);
    try {
      await action();
      setAnnouncement("صفحهٔ خالی افزوده شد.");
    } catch {
      setActionError("صفحهٔ خالی افزوده نشد. نسخهٔ تازهٔ کتاب دریافت می‌شود؛ دوباره تلاش کنید.");
    }
  };

  const insertAfter = async (itemId: string) => {
    const itemIndex = orderRef.current.indexOf(itemId);
    const beforeItemId = orderRef.current[itemIndex + 1] ?? null;
    await onInsertBlank(beforeItemId);
  };

  return (
    <div className="space-y-4">
      <div className="sr-only" aria-live="polite">
        {announcement}
      </div>
      {actionError ? (
        <div role="alert" className="rounded-[16px] bg-danger-bg px-4 py-3 text-[12px] font-bold leading-6 text-danger-text">
          {actionError}
        </div>
      ) : null}

      <div className="flex flex-col gap-3 rounded-[20px] bg-cream/55 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-surface px-3 py-1.5 text-[12px] font-extrabold text-accent-2 shadow-soft">
              {pageMode === "SINGLE_PAGE" ? "عکسِ تک‌صفحه" : "عکسِ دوصفحه‌ای"}
            </span>
            <span className="text-[12px] font-bold text-muted">
              <Num>{visualSpreads.length}</Num> ورق · <Num>{imageCount}</Num> تصویر
              {alignmentCount > 0 ? <> · <Num>{alignmentCount}</Num> صفحهٔ خالی</> : null}
            </span>
          </div>
          <p className="mt-2 text-[12px] leading-6 text-muted-2">
            {pageMode === "SINGLE_PAGE"
              ? "هر کارت همان چیزی است که کودک می‌بیند: ابتدا صفحهٔ راست و سپس صفحهٔ چپ."
              : "هر تصویر عریض، یک ورق کامل است و هنگام ورق‌زدن از خط عطف به دو نیم تقسیم می‌شود."}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={onPreview}
            disabled={visualSpreads.length === 0}
            className="flex min-h-11 items-center gap-2 rounded-[14px] bg-surface px-3 text-[13px] font-bold text-ink shadow-soft disabled:opacity-45"
          >
            <BookOpenCheck className="h-4.5 w-4.5 text-accent-2" />
            پیش‌نمایش کودک
          </button>
          <button
            type="button"
            onClick={onAdd}
            className="flex min-h-11 items-center gap-2 rounded-[14px] bg-accent-2 px-3 text-[13px] font-bold text-white shadow-cta"
          >
            <ScanLine className="h-4.5 w-4.5" />
            اسکن و افزودن
          </button>
        </div>
      </div>

      {visualSpreads.length === 0 ? (
        <button
          type="button"
          onClick={onAdd}
          className="grid min-h-52 w-full place-items-center rounded-[22px] border-2 border-dashed border-field-border bg-surface/55 p-6 text-accent-2 transition hover:bg-fill-2/40 active:scale-[0.995]"
        >
          <span className="flex flex-col items-center gap-3 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-fill-2">
              <ImagePlus className="h-7 w-7" />
            </span>
            <span className="font-extrabold">اولین صفحه‌ها را اسکن کنید</span>
            <span className="max-w-md text-[12px] font-normal leading-6 text-muted">
              برش، صاف‌کردن و بهبود تصویر پیش از افزودن انجام می‌شود و اصل عکس برای ویرایش دوباره می‌ماند.
            </span>
          </span>
        </button>
      ) : (
        <div
          ref={listRef}
          className="grid gap-4 xl:grid-cols-2"
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={cancelDrag}
        >
          {visualSpreads.map((spread, spreadIndex) => (
            <article
              key={spread.id}
              className="overflow-hidden rounded-[22px] border border-hairline bg-surface shadow-soft"
            >
              <div className="flex items-center justify-between px-3 py-2.5 sm:px-4">
                <span className="text-[12px] font-extrabold text-muted-2">
                  ورق <Num>{spreadIndex + 1}</Num>
                </span>
                <span className="text-[11px] text-muted">
                  {pageMode === "SINGLE_PAGE" ? "راست ← چپ" : "تصویر کامل"}
                </span>
              </div>
              {pageMode === "SINGLE_PAGE" ? (
                <div dir="rtl" className="grid aspect-[2/1] grid-cols-2 bg-[#e9dec9] p-1 sm:p-1.5">
                  <LeafCard
                    item={spread.right!}
                    side="راست"
                    index={orderRef.current.indexOf(spread.right!.id)}
                    total={order.length}
                    dragging={dragId === spread.right!.id}
                    disabled={busy || saving}
                    onMove={moveBy}
                    onDragStart={startDrag}
                    onInsertBefore={() => runBlankInsert(() => onInsertBlank(spread.right!.id))}
                    onInsertAfter={() => runBlankInsert(() => insertAfter(spread.right!.id))}
                    onEdit={onEdit}
                    onDelete={setPendingDelete}
                  />
                  <LeafCard
                    item={spread.left!}
                    side="چپ"
                    index={orderRef.current.indexOf(spread.left!.id)}
                    total={order.length}
                    dragging={dragId === spread.left!.id}
                    disabled={busy || saving}
                    onMove={moveBy}
                    onDragStart={startDrag}
                    onInsertBefore={() => runBlankInsert(() => onInsertBlank(spread.left!.id))}
                    onInsertAfter={() => runBlankInsert(() => insertAfter(spread.left!.id))}
                    onEdit={onEdit}
                    onDelete={setPendingDelete}
                  />
                </div>
              ) : (
                <div className="aspect-[2/1] bg-[#e9dec9] p-1.5">
                  <LeafCard
                    item={spread.image!}
                    side="دوصفحه"
                    index={orderRef.current.indexOf(spread.image!.id)}
                    total={order.length}
                    dragging={dragId === spread.image!.id}
                    disabled={busy || saving}
                    wide
                    onMove={moveBy}
                    onDragStart={startDrag}
                    onInsertBefore={() => undefined}
                    onInsertAfter={() => undefined}
                    onEdit={onEdit}
                    onDelete={setPendingDelete}
                  />
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {visualSpreads.length > 0 ? (
        <button
          type="button"
          onClick={onAdd}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-[18px] border-2 border-dashed border-field-border bg-surface/45 text-[14px] font-bold text-accent-2 transition hover:bg-fill-2/40 active:scale-[0.99]"
        >
          <Plus className="h-5 w-5" />
          اسکن صفحه‌های بیشتر
        </button>
      ) : null}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={pendingDelete?.kind === "BLANK" ? "صفحهٔ خالی حذف شود؟" : "این صفحه حذف شود؟"}
        message="حذف یا جابه‌جایی صفحه، زمان‌بندی خوانش‌ها را برای بازبینی علامت می‌زند."
        loading={deleting}
        onCancel={() => {
          if (!deleting) setPendingDelete(null);
        }}
        onConfirm={() => {
          const item = pendingDelete;
          if (!item || deleting) return;
          setDeleting(true);
          setActionError(null);
          void Promise.resolve(onDelete(item.id))
            .then(() => {
              setPendingDelete(null);
              setAnnouncement("صفحه حذف شد.");
            })
            .catch(() => {
              setActionError("صفحه حذف نشد. نسخهٔ تازهٔ کتاب دریافت می‌شود؛ دوباره تلاش کنید.");
            })
            .finally(() => setDeleting(false));
        }}
      />
    </div>
  );
}

function LeafCard({
  item,
  side,
  index,
  total,
  dragging,
  disabled,
  wide = false,
  onMove,
  onDragStart,
  onInsertBefore,
  onInsertAfter,
  onEdit,
  onDelete,
}: {
  item: ComposerPageItem;
  side: string;
  index: number;
  total: number;
  dragging: boolean;
  disabled: boolean;
  wide?: boolean;
  onMove: (id: string, delta: number) => void;
  onDragStart: (id: string, event: React.PointerEvent<HTMLButtonElement>) => void;
  onInsertBefore: () => void | Promise<void>;
  onInsertAfter: () => void | Promise<void>;
  onEdit?: (pageId: string) => void;
  onDelete: (item: ComposerPageItem) => void;
}) {
  const padding = item.blankRole === "PADDING";
  const blank = item.kind === "BLANK";
  return (
    <div
      data-composer-item={padding ? undefined : item.id}
      className={clsx(
        "group relative min-h-0 overflow-hidden bg-[#fffdf6] shadow-[inset_0_0_0_1px_rgba(91,70,43,.1)] transition",
        wide ? "h-full rounded-[14px]" : "h-full first:rounded-r-[14px] last:rounded-l-[14px]",
        dragging && "z-20 scale-[1.025] opacity-80 ring-2 ring-accent-2",
      )}
    >
      {blank ? (
        <div className="grid h-full place-items-center bg-[radial-gradient(circle_at_center,#fffdf7,#f5eddc)] p-2 text-center">
          <div>
            <BookOpenCheck className="mx-auto h-6 w-6 text-[#b6a689]" />
            <p className="mt-1 text-[11px] font-extrabold text-[#8d7c60]">
              {padding ? "خالیِ خودکار" : "صفحهٔ خالی"}
            </p>
            <p className="mt-0.5 text-[9px] text-[#a5967d]">{side}</p>
          </div>
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.thumbnailUrl || item.imageUrl || ""}
          alt={`صفحهٔ ${side}`}
          className="h-full w-full select-none object-contain"
          draggable={false}
        />
      )}

      <span className="absolute right-2 top-2 rounded-full bg-black/65 px-2 py-1 text-[10px] font-bold text-white">
        {side}
      </span>

      {!padding ? (
        <div
          role="group"
          aria-label={`کارهای صفحهٔ ${side}`}
          className="no-scrollbar absolute inset-x-1.5 bottom-1.5 flex items-center gap-1 overflow-x-auto rounded-[12px] bg-black/70 p-1 opacity-100 backdrop-blur-sm sm:pointer-events-none sm:opacity-0 sm:transition sm:group-focus-within:pointer-events-auto sm:group-focus-within:opacity-100 sm:group-hover:pointer-events-auto sm:group-hover:opacity-100"
        >
          <button
            type="button"
            onClick={() => onMove(item.id, -1)}
            disabled={disabled || index <= 0}
            aria-label="انتقال به خانهٔ قبلی"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-[9px] bg-white/90 text-ink disabled:opacity-35"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onPointerDown={(event) => onDragStart(item.id, event)}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight") {
                event.preventDefault();
                onMove(item.id, -1);
              }
              if (event.key === "ArrowLeft") {
                event.preventDefault();
                onMove(item.id, 1);
              }
            }}
            disabled={disabled}
            aria-label="کشیدن برای جابه‌جایی"
            className="grid h-12 w-12 shrink-0 touch-none place-items-center rounded-[9px] bg-accent-2 text-white disabled:opacity-40"
          >
            <GripVertical className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onMove(item.id, 1)}
            disabled={disabled || index < 0 || index >= total - 1}
            aria-label="انتقال به خانهٔ بعدی"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-[9px] bg-white/90 text-ink disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          {onEdit && !blank ? (
            <button
              type="button"
              onClick={() => onEdit(item.id)}
              disabled={disabled}
              aria-label="ویرایش دوبارهٔ تصویر"
              className="grid h-12 w-12 shrink-0 place-items-center rounded-[9px] bg-white/90 text-accent-2 disabled:opacity-35"
            >
              <Pencil className="h-4 w-4" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => onDelete(item)}
            disabled={disabled}
            aria-label="حذف صفحه"
            className="grid h-12 w-12 shrink-0 place-items-center rounded-[9px] bg-danger-text text-white disabled:opacity-35"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          {!wide ? (
            <>
              <button
                type="button"
                onClick={() => void onInsertBefore()}
                disabled={disabled}
                aria-label="افزودن صفحهٔ خالی پیش از این صفحه"
                className="grid h-12 w-12 shrink-0 place-items-center rounded-[9px] bg-white/90 text-accent-2 disabled:opacity-35"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => void onInsertAfter()}
                disabled={disabled}
                aria-label="افزودن صفحهٔ خالی پس از این صفحه"
                className="grid h-12 w-12 shrink-0 place-items-center rounded-[9px] bg-white/90 text-accent-2 disabled:opacity-35"
              >
                <Plus className="h-4 w-4" />
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function isPageItem(value: ComposerPageItem | undefined): value is ComposerPageItem {
  return Boolean(value);
}

function toVisualSpreads(
  pageMode: "SINGLE_PAGE" | "DOUBLE_SPREAD",
  originalSpreads: ComposerSpread[],
  items: ComposerPageItem[],
): ComposerSpread[] {
  if (pageMode === "DOUBLE_SPREAD") {
    return items.map((image, index) => ({
      id: originalSpreads.find((spread) => spread.image?.id === image.id)?.id ?? `preview-${image.id}`,
      index,
      image,
    }));
  }
  const result: ComposerSpread[] = [];
  for (let index = 0; index < items.length; index += 2) {
    const right = items[index];
    const left = items[index + 1];
    if (!right || !left) continue;
    const existing = originalSpreads.find(
      (spread) => spread.right?.id === right.id && spread.left?.id === left.id,
    );
    result.push({
      id: existing?.id ?? `preview-${right.id}-${left.id}`,
      index: result.length,
      right,
      left,
    });
  }
  return result;
}
