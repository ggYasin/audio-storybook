"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ImageOff, RefreshCw } from "lucide-react";
import { clsx } from "clsx";
import type { ChildLeaf, ChildSpread } from "@/lib/childBook";

type TurnDirection = "previous" | "next";

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(query.matches);
    sync();
    query.addEventListener?.("change", sync);
    return () => query.removeEventListener?.("change", sync);
  }, []);
  return reduced;
}

function LeafImage({ leaf }: { leaf: ChildLeaf }) {
  const [failed, setFailed] = useState(false);

  if (leaf.kind === "BLANK") {
    return (
      <div className="book-leaf__blank" aria-label={leaf.label}>
        <span aria-hidden="true" />
      </div>
    );
  }

  if (failed) {
    return (
      <button
        type="button"
        className="book-leaf__error"
        onClick={() => setFailed(false)}
        aria-label={`تلاش دوباره برای ${leaf.label}`}
      >
        <ImageOff className="h-8 w-8" aria-hidden="true" />
        <span>تصویر باز نشد</span>
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
      </button>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={leaf.imageUrl ?? ""}
      alt={leaf.label}
      draggable={false}
      decoding="async"
      onError={() => setFailed(true)}
      className={clsx("book-leaf__image", {
        "book-leaf__image--wide-left": leaf.crop === "LEFT_HALF",
        "book-leaf__image--wide-right": leaf.crop === "RIGHT_HALF",
      })}
    />
  );
}

/** Static canonical spread renderer, shared by the child fallback and parent preview tools. */
export function BookSpreadView({
  spread,
  className,
  announce = true,
}: {
  spread: ChildSpread | null;
  className?: string;
  announce?: boolean;
}) {
  if (!spread) {
    return (
      <div className={clsx("book-spread book-spread--empty", className)}>
        <BookOpen className="h-14 w-14" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div
      className={clsx("book-spread", className)}
      aria-label={`بازهٔ ${spread.index + 1}`}
      aria-live={announce ? "polite" : "off"}
      data-testid="page-spread"
    >
      <div className="book-leaf book-leaf--right">
        <LeafImage leaf={spread.right} />
      </div>
      <div className="book-leaf book-leaf--left">
        <LeafImage leaf={spread.left} />
      </div>
      <div className="book-spread__gutter" aria-hidden="true" />
    </div>
  );
}

function makeLeafElement(leaf: ChildLeaf): HTMLElement {
  const element = document.createElement("div");
  element.className = "book-leaf book-leaf--engine";
  element.dataset.density = "soft";
  element.setAttribute("aria-label", leaf.label);

  if (leaf.kind === "BLANK" || !leaf.imageUrl) {
    const blank = document.createElement("div");
    blank.className = "book-leaf__blank";
    element.appendChild(blank);
    return element;
  }

  const imageUrl = leaf.imageUrl;
  const image = document.createElement("img");
  image.src = imageUrl;
  image.alt = leaf.label;
  image.draggable = false;
  image.decoding = "async";
  image.loading = "lazy";
  image.className = clsx("book-leaf__image", {
    "book-leaf__image--wide-left": leaf.crop === "LEFT_HALF",
    "book-leaf__image--wide-right": leaf.crop === "RIGHT_HALF",
  });

  const error = document.createElement("button");
  error.type = "button";
  error.className = "book-leaf__error";
  error.hidden = true;
  error.setAttribute("aria-label", `تلاش دوباره برای ${leaf.label}`);
  error.textContent = "تصویر باز نشد — تلاش دوباره";
  error.addEventListener("click", () => {
    error.hidden = true;
    image.hidden = false;
    image.src = `${imageUrl}${imageUrl.includes("?") ? "&" : "?"}retry=${Date.now()}`;
  });
  image.addEventListener("error", () => {
    image.hidden = true;
    error.hidden = false;
  });
  element.append(image, error);
  return element;
}

export function enginePageForSpread(spreadIndex: number, spreadCount: number) {
  const safeIndex = Number.isFinite(spreadIndex) ? spreadIndex : 0;
  const safeCount = Math.max(0, Number.isFinite(spreadCount) ? spreadCount : 0);
  return Math.max(0, (safeCount - 1 - safeIndex) * 2);
}

export function spreadForEnginePage(enginePage: number, spreadCount: number) {
  const safePage = Number.isFinite(enginePage) ? enginePage : 0;
  const safeCount = Math.max(0, Number.isFinite(spreadCount) ? spreadCount : 0);
  return Math.max(0, Math.min(safeCount - 1, safeCount - 1 - Math.floor(safePage / 2)));
}

/**
 * RTL adapter around StPageFlip. The engine gets a reversed, even leaf list so a rightward drag
 * advances a Persian book. React owns only the outer host; the library may safely destroy its
 * imperative child node during cleanup.
 */
export function PageTurnBook({
  spreads,
  spreadIndex,
  onSpreadChange,
  onInteractionStart,
  onSettled,
  className,
}: {
  spreads: ChildSpread[];
  spreadIndex: number;
  onSpreadChange: (spreadIndex: number) => void;
  onInteractionStart?: () => void;
  onSettled?: () => void;
  className?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<import("page-flip").PageFlip | null>(null);
  const engineSpreadRef = useRef(spreadIndex);
  const callbacksRef = useRef({ onSpreadChange, onInteractionStart, onSettled });
  const fallbackSpreadRef = useRef(spreadIndex);
  const fallbackSettledTimerRef = useRef<number | null>(null);
  const [engineReady, setEngineReady] = useState(false);
  const reducedMotion = useReducedMotion();
  const gestureRef = useRef<{ x: number; y: number; at: number } | null>(null);
  const spreadSignature = useMemo(
    () =>
      spreads
        .map((spread) =>
          [spread.id, spread.right.id, spread.right.imageUrl, spread.left.id, spread.left.imageUrl].join("|"),
        )
        .join("::"),
    [spreads],
  );

  callbacksRef.current = { onSpreadChange, onInteractionStart, onSettled };

  useEffect(() => {
    for (let offset = -1; offset <= 2; offset += 1) {
      const spread = spreads[spreadIndex + offset];
      if (!spread) continue;
      for (const leaf of [spread.right, spread.left]) {
        if (!leaf.imageUrl) continue;
        const image = new Image();
        image.decoding = "async";
        image.src = leaf.imageUrl;
        void image.decode?.().catch(() => undefined);
      }
    }
  }, [spreadIndex, spreads]);

  useEffect(() => {
    const outer = hostRef.current;
    if (!outer || spreads.length === 0 || reducedMotion) {
      setEngineReady(false);
      return;
    }

    let disposed = false;
    const engineHost = document.createElement("div");
    engineHost.className = "page-flip-engine";
    outer.appendChild(engineHost);

    const startEngine = async () => {
      try {
        const { PageFlip } = await import("page-flip");
        if (disposed) return;
        const engine = new PageFlip(engineHost, {
          size: "stretch",
          width: 680,
          height: 700,
          minWidth: 150,
          maxWidth: 980,
          minHeight: 155,
          maxHeight: 820,
          startPage: enginePageForSpread(spreadIndex, spreads.length),
          usePortrait: false,
          showCover: false,
          drawShadow: true,
          maxShadowOpacity: 0.42,
          flippingTime: 720,
          mobileScrollSupport: false,
          swipeDistance: 28,
          showPageCorners: true,
          disableFlipByClick: true,
          clickEventForward: true,
          useMouseEvents: true,
          autoSize: true,
        });

        // [right0,left0,right1,left1] reversed becomes the left/right order expected by the LTR
        // engine while retaining Persian physical progression from the final engine spread.
        const leaves = spreads.flatMap((spread) => [spread.right, spread.left]).reverse();
        engine.loadFromHTML(leaves.map(makeLeafElement));
        engine.on<number | { page?: number }>("flip", (event) => {
          // StPageFlip emits the page number directly.  The object form is accepted
          // defensively for patched/older builds, but must never propagate NaN.
          const enginePage = typeof event.data === "number" ? event.data : event.data?.page;
          const next = spreadForEnginePage(enginePage ?? 0, spreads.length);
          engineSpreadRef.current = next;
          callbacksRef.current.onSpreadChange(next);
        });
        engine.on<string>("changeState", (event) => {
          if (event.data === "read") {
            callbacksRef.current.onSettled?.();
          }
        });
        engineRef.current = engine;
        engineSpreadRef.current = spreadIndex;
        setEngineReady(true);
      } catch {
        if (!disposed) setEngineReady(false);
      }
    };
    void startEngine();

    return () => {
      disposed = true;
      setEngineReady(false);
      const engine = engineRef.current;
      engineRef.current = null;
      if (engine) {
        try {
          engine.off("flip");
          engine.off("changeState");
          engine.destroy();
        } catch {
          engineHost.remove();
        }
      } else {
        engineHost.remove();
      }
    };
    // `spreadSignature` intentionally rebuilds only when leaf identity/media changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion, spreadSignature]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !engineReady || spreadIndex === engineSpreadRef.current) return;
    const previous = engineSpreadRef.current;
    engineSpreadRef.current = spreadIndex;
    if (Math.abs(previous - spreadIndex) > 1) {
      engine.turnToPage(enginePageForSpread(spreadIndex, spreads.length));
      callbacksRef.current.onSettled?.();
    } else if (spreadIndex > previous) {
      engine.flipPrev("top");
    } else {
      engine.flipNext("top");
    }
  }, [engineReady, spreadIndex, spreads.length]);

  // Static/reduced-motion turns still have a lifecycle: parent controls pause narration before
  // changing the spread and need the same settled signal that the animated engine emits.
  useEffect(() => {
    const previous = fallbackSpreadRef.current;
    fallbackSpreadRef.current = spreadIndex;
    if (previous === spreadIndex || engineRef.current) return;
    if (fallbackSettledTimerRef.current !== null) {
      window.clearTimeout(fallbackSettledTimerRef.current);
    }
    fallbackSettledTimerRef.current = window.setTimeout(() => {
      fallbackSettledTimerRef.current = null;
      callbacksRef.current.onSettled?.();
    }, reducedMotion ? 0 : 220);
  }, [reducedMotion, spreadIndex]);

  useEffect(
    () => () => {
      if (fallbackSettledTimerRef.current !== null) {
        window.clearTimeout(fallbackSettledTimerRef.current);
      }
    },
    [],
  );

  const fallbackTurn = (direction: TurnDirection) => {
    const next = direction === "next" ? spreadIndex + 1 : spreadIndex - 1;
    if (next < 0 || next >= spreads.length) return;
    callbacksRef.current.onInteractionStart?.();
    callbacksRef.current.onSpreadChange(next);
  };

  return (
    <div
      ref={hostRef}
      className={clsx("page-turn-book", className)}
      dir="ltr"
      data-engine={engineReady ? "page-flip" : "fallback"}
      data-testid="page-turn-book"
      onPointerDownCapture={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        gestureRef.current = { x: event.clientX, y: event.clientY, at: performance.now() };
        callbacksRef.current.onInteractionStart?.();
      }}
      onPointerUp={(event) => {
        if (engineReady) {
          gestureRef.current = null;
          return;
        }
        const start = gestureRef.current;
        gestureRef.current = null;
        if (!start) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (performance.now() - start.at > 900 || Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.2) {
          callbacksRef.current.onSettled?.();
          return;
        }
        fallbackTurn(dx > 0 ? "next" : "previous");
      }}
      onPointerCancel={() => {
        gestureRef.current = null;
        callbacksRef.current.onSettled?.();
      }}
      aria-label={`بازهٔ ${spreadIndex + 1} از ${spreads.length}`}
    >
      {!engineReady && (
        <BookSpreadView
          key={spreads[spreadIndex]?.id ?? "empty"}
          spread={spreads[spreadIndex] ?? null}
          className="book-spread--fallback"
        />
      )}
    </div>
  );
}
