"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CloudUpload,
  GripVertical,
  ImagePlus,
  Images,
  Loader2,
  Pencil,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  WifiOff,
} from "lucide-react";
import { BackButton, Content, Header, Loading, Screen } from "@/components/ui";
import { Banner, Num } from "@/components/forms";
import { ConfirmDialog } from "@/components/overlays";
import { useBook, qk } from "@/lib/hooks";
import { detectCapturedPage, processCapturedPage } from "@/lib/capture-processing";
import {
  clearCaptureDraft,
  loadCaptureDraft,
  saveCaptureDraft,
  type PersistedCaptureItem,
} from "@/lib/capture-drafts";
import {
  DEFAULT_CAPTURE_RECIPE,
  capturePresetLabel,
  captureWarningLabel,
  hashDistance,
  moveCaptureItem,
  normalizeCaptureRecipe,
  perceptualHash,
  recipeForExistingPage,
  type CapturePageMode,
  type CapturePreset,
  type CaptureRecipe,
  type CaptureWarning,
} from "@/lib/capture-studio";
import { cloneCorners } from "@/lib/quad";
import { CameraSession } from "./CameraSession";
import { CapturePageEditor } from "./CapturePageEditor";

type ItemStatus = "processing" | "ready" | "uploading" | "uploaded" | "error";

type StudioItem = {
  id: string;
  name: string;
  sourceBlob: Blob;
  renderedBlob?: Blob;
  sourceUrl: string;
  renderedUrl?: string;
  recipe: CaptureRecipe;
  warnings: CaptureWarning[];
  fingerprint?: string;
  status: ItemStatus;
  progress: number;
  error?: string;
  width?: number;
  height?: number;
  createdAt: number;
};

type EditablePageResponse = {
  id: string;
  bookId: string;
  pageMode: CapturePageMode;
  imageUrl: string;
  originalUrl: string | null;
  hasOriginal?: boolean;
  editRecipe: Partial<CaptureRecipe> | null;
  gutterRatio: number | null;
  contentRevision: number;
};

class UploadRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly currentRevision?: number,
  ) {
    super(message);
    this.name = "UploadRequestError";
  }
}

type UploadResponse = {
  error?: string;
  contentRevision?: number;
  currentRevision?: number;
};

const MAX_BATCH = 40;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

const makeId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const loadCanvas = (blob: Blob, maxDimension = 1600) =>
  new Promise<HTMLCanvasElement>((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) {
        reject(new Error("Canvas unavailable"));
        return;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("این فایل تصویر قابل خواندن نیست."));
    };
    image.src = url;
  });

const canvasToJpeg = (canvas: HTMLCanvasElement, quality = 0.94) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("ساخت تصویر ممکن نشد."))),
      "image/jpeg",
      quality,
    ),
  );

function uniqueWarnings(warnings: CaptureWarning[]) {
  return [...new Set(warnings)];
}

function statusLabel(item: StudioItem) {
  if (item.status === "processing") return "در حال اصلاح";
  if (item.status === "uploading") return `ارسال ${Math.round(item.progress)}٪`;
  if (item.status === "uploaded") return "اضافه شد";
  if (item.status === "error") return "نیاز به تلاش دوباره";
  return item.warnings.length > 0 ? "آماده، با هشدار" : "آماده";
}

function uploadPage(
  bookId: string,
  item: StudioItem,
  pageMode: CapturePageMode,
  expectedRevision: number,
  onProgress: (value: number) => void,
) {
  return new Promise<{ contentRevision?: number }>((resolve, reject) => {
    if (!item.renderedBlob) {
      reject(new Error("ابتدا تصویر را دوباره پردازش کنید."));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/books/${encodeURIComponent(bookId)}/pages`);
    xhr.timeout = 120_000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress((event.loaded / event.total) * 100);
    };
    xhr.onerror = () => reject(new Error("ارتباط با سرور قطع شد. عکس در پیش‌نویس می‌ماند."));
    xhr.ontimeout = () => reject(new Error("ارسال طول کشید. دوباره تلاش کنید."));
    xhr.onload = () => {
      let body: UploadResponse | null = null;
      try {
        body = JSON.parse(xhr.responseText) as UploadResponse;
      } catch {
        // An empty success response is still a success.
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(body ?? {});
      } else {
        if (xhr.status === 401 && navigator.onLine) window.location.href = "/login";
        reject(
          new UploadRequestError(
            body?.error || "ارسال تصویر انجام نشد.",
            xhr.status,
            body?.currentRevision,
          ),
        );
      }
    };
    const form = new FormData();
    const fileName = item.name.replace(/\.[^.]+$/, "") || `page-${item.id}`;
    const file = new File([item.renderedBlob], `${fileName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
    form.append("files", file);
    // This is already orientation-normalized, bounded to 4096px and re-encoded, so EXIF/GPS does
    // not leave the device. The backend stores it privately for future non-destructive re-editing.
    form.append(
      "originals",
      new File([item.sourceBlob], `${fileName}.source.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
      }),
    );
    form.append("expectedRevision", String(expectedRevision));
    form.append(
      "items",
      JSON.stringify([
        {
          clientId: item.id,
          gutterRatio: pageMode === "DOUBLE_SPREAD" ? 0.5 : undefined,
          editRecipe: item.recipe,
        },
      ]),
    );
    xhr.send(form);
  });
}

async function loadEditablePage(pageId: string): Promise<EditablePageResponse> {
  const response = await fetch(`/api/pages/${encodeURIComponent(pageId)}`);
  const body = (await response.json().catch(() => null)) as
    | (EditablePageResponse & { error?: string })
    | null;
  if (!response.ok || !body) {
    throw new Error(body?.error || "اطلاعات صفحه برای ویرایش باز نشد.");
  }
  return body;
}

function replacePageRendition(
  pageId: string,
  item: StudioItem,
  pageMode: CapturePageMode,
  expectedRevision: number,
  onProgress: (value: number) => void,
) {
  return new Promise<{ contentRevision?: number }>((resolve, reject) => {
    if (!item.renderedBlob) {
      reject(new Error("تصویر اصلاح‌شده آماده نیست."));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open("PATCH", `/api/pages/${encodeURIComponent(pageId)}`);
    xhr.timeout = 120_000;
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress((event.loaded / event.total) * 100);
    };
    xhr.onerror = () => reject(new Error("ارتباط با سرور قطع شد؛ تغییرها هنوز ذخیره نشده‌اند."));
    xhr.ontimeout = () => reject(new Error("ذخیره طول کشید. دوباره تلاش کنید."));
    xhr.onload = () => {
      let body: UploadResponse = {};
      try {
        body = JSON.parse(xhr.responseText || "{}") as typeof body;
      } catch {
        // Preserve the generic Persian error for an unexpected proxy/server response.
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body);
      else {
        if (xhr.status === 401 && navigator.onLine) window.location.href = "/login";
        reject(
          new UploadRequestError(
            body.error || "ذخیرهٔ صفحه انجام نشد.",
            xhr.status,
            body.currentRevision,
          ),
        );
      }
    };
    const form = new FormData();
    form.append(
      "file",
      new File([item.renderedBlob], `${item.name.replace(/\.[^.]+$/, "")}.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
      }),
    );
    form.append("editRecipe", JSON.stringify(item.recipe));
    if (pageMode === "DOUBLE_SPREAD") form.append("gutterRatio", "0.5");
    form.append("expectedRevision", String(expectedRevision));
    xhr.send(form);
  });
}

export function PageCaptureStudio({
  bookId,
  initialPageId,
}: {
  bookId: string;
  initialPageId?: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: book, isLoading, refetch: refetchBook } = useBook(bookId);
  const [items, setItems] = useState<StudioItem[]>([]);
  const itemsRef = useRef(items);
  const urlsRef = useRef(new Set<string>());
  const preparationControllers = useRef(new Map<string, AbortController>());
  const revisionRef = useRef(1);
  const [hydrated, setHydrated] = useState(false);
  const [editLoading, setEditLoading] = useState(Boolean(initialPageId));
  const [restored, setRestored] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [batchPreset, setBatchPreset] = useState<CapturePreset>("auto");
  const [uploadingAll, setUploadingAll] = useState(false);
  const [done, setDone] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [conflictItemId, setConflictItemId] = useState<string | null>(null);
  const conflictItemIdRef = useRef<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const galleryRef = useRef<HTMLInputElement>(null);
  const deviceCameraRef = useRef<HTMLInputElement>(null);

  const pageMode = (book?.pageMode ?? "SINGLE_PAGE") as CapturePageMode;
  const editMode = Boolean(initialPageId);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    const refresh = () => setOnline(navigator.onLine);
    refresh();
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
    };
  }, []);

  useEffect(() => {
    if (!editMode || !dirty || done) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [dirty, done, editMode]);

  const ownUrl = useCallback((blob: Blob) => {
    const url = URL.createObjectURL(blob);
    urlsRef.current.add(url);
    return url;
  }, []);

  useEffect(
    () => () => {
      for (const controller of preparationControllers.current.values()) controller.abort();
      preparationControllers.current.clear();
      for (const url of urlsRef.current) URL.revokeObjectURL(url);
      urlsRef.current.clear();
    },
    [],
  );

  useEffect(() => {
    if (!book) return;
    revisionRef.current = book.contentRevision;
  }, [book]);

  useEffect(() => {
    if (!book || !initialPageId || hydrated) return;
    let cancelled = false;
    setEditLoading(true);
    void loadEditablePage(initialPageId)
      .then(async (page) => {
        if (page.bookId !== bookId) throw new Error("این صفحه متعلق به کتاب دیگری است.");
        if (page.pageMode !== book.pageMode) {
          throw new Error("نوع این صفحه با نوع کتاب هماهنگ نیست؛ به صفحهٔ کتاب برگردید.");
        }
        const sourceResponse = await fetch(page.originalUrl ?? page.imageUrl);
        const renderedResponse = await fetch(page.imageUrl);
        if (!sourceResponse.ok || !renderedResponse.ok) {
          throw new Error("فایل صفحه برای ویرایش باز نشد.");
        }
        const [sourceBlob, renderedBlob] = await Promise.all([
          sourceResponse.blob(),
          renderedResponse.blob(),
        ]);
        if (cancelled) return;
        const recipe = recipeForExistingPage(page.editRecipe, page.gutterRatio);
        const item: StudioItem = {
          id: page.id,
          name: `page-${page.id}.jpg`,
          sourceBlob,
          renderedBlob,
          sourceUrl: ownUrl(sourceBlob),
          renderedUrl: ownUrl(renderedBlob),
          recipe,
          warnings: [],
          status: "ready",
          progress: 0,
          createdAt: Date.now(),
        };
        revisionRef.current = page.contentRevision;
        itemsRef.current = [item];
        setItems([item]);
        setSelectedId(item.id);
        if (page.hasOriginal === false || !page.originalUrl) {
          setMessage("نسخهٔ اصلی این صفحهٔ قدیمی موجود نیست؛ ویرایش از تصویر فعلی انجام می‌شود.");
        }
      })
      .catch((reason) => {
        if (!cancelled) {
          setMessage(reason instanceof Error ? reason.message : "صفحه برای ویرایش باز نشد.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setEditLoading(false);
          setHydrated(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [book, bookId, hydrated, initialPageId, ownUrl]);

  useEffect(() => {
    if (!book || hydrated || initialPageId) return;
    let cancelled = false;
    void loadCaptureDraft(bookId, pageMode)
      .then((draft) => {
        if (cancelled || !draft) return;
        const recovered = draft.items.map<StudioItem>((item) => ({
          ...item,
          sourceUrl: ownUrl(item.sourceBlob),
          renderedUrl: item.renderedBlob ? ownUrl(item.renderedBlob) : undefined,
          status: item.renderedBlob ? "ready" : "error",
          progress: 0,
          error: item.renderedBlob ? undefined : "پردازش این عکس کامل نشده بود.",
        }));
        setItems(recovered);
        setRestored(recovered.length > 0);
      })
      .finally(() => {
        if (!cancelled) setHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, [book, bookId, hydrated, initialPageId, ownUrl, pageMode]);

  useEffect(() => {
    if (!hydrated || !book || editMode) return;
    const timer = window.setTimeout(() => {
      const persistable: PersistedCaptureItem[] = items
        .filter((item) => item.status !== "uploaded")
        .map((item) => ({
          id: item.id,
          name: item.name,
          sourceBlob: item.sourceBlob,
          renderedBlob: item.renderedBlob,
          recipe: item.recipe,
          warnings: item.warnings,
          fingerprint: item.fingerprint,
          state:
            item.status === "processing"
              ? "processing"
              : item.status === "error"
                ? "error"
                : "ready",
          error: item.error,
          createdAt: item.createdAt,
        }));
      void saveCaptureDraft(bookId, pageMode, persistable).catch(() => {
        setMessage("ذخیرهٔ پیش‌نویس روی این دستگاه ممکن نشد؛ این صفحه را باز نگه دارید.");
      });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [book, bookId, editMode, hydrated, items, pageMode]);

  const persistDraftNow = useCallback(async () => {
    if (editMode || !hydrated) return;
    const persistable: PersistedCaptureItem[] = itemsRef.current
      .filter((item) => item.status !== "uploaded")
      .map((item) => ({
        id: item.id,
        name: item.name,
        sourceBlob: item.sourceBlob,
        renderedBlob: item.renderedBlob,
        recipe: item.recipe,
        warnings: item.warnings,
        fingerprint: item.fingerprint,
        state: item.status === "processing" ? "processing" : item.status === "error" ? "error" : "ready",
        error: item.error,
        createdAt: item.createdAt,
      }));
    await saveCaptureDraft(bookId, pageMode, persistable);
  }, [bookId, editMode, hydrated, pageMode]);

  const returnToBook = useCallback(async () => {
    if (editMode && dirty && !done) {
      setLeaveOpen(true);
      return;
    }
    try {
      await persistDraftNow();
    } catch {
      setMessage("ذخیرهٔ پیش‌نویس روی این دستگاه ممکن نشد؛ پیش از خروج دوباره تلاش کنید.");
      return;
    }
    router.replace(`/parent/b/${bookId}`);
  }, [bookId, dirty, done, editMode, persistDraftNow, router]);

  const updateItem = useCallback((id: string, update: Partial<StudioItem>) => {
    const next = itemsRef.current.map((item) =>
      item.id === id ? { ...item, ...update } : item,
    );
    itemsRef.current = next;
    setItems(next);
  }, []);

  const processItem = useCallback(
    async (
      id: string,
      nextRecipe?: CaptureRecipe,
      inheritedWarnings: CaptureWarning[] = [],
      signal?: AbortSignal,
    ) => {
      const item = itemsRef.current.find((candidate) => candidate.id === id);
      if (!item) return;
      const recipe = normalizeCaptureRecipe(nextRecipe ?? item.recipe);
      updateItem(id, { status: "processing", error: undefined, recipe, progress: 0 });
      try {
        const result = await processCapturedPage(item.sourceBlob, recipe, pageMode, signal);
        const latest = itemsRef.current.find((candidate) => candidate.id === id);
        if (!latest) return;
        if (latest.renderedUrl && urlsRef.current.has(latest.renderedUrl)) {
          URL.revokeObjectURL(latest.renderedUrl);
          urlsRef.current.delete(latest.renderedUrl);
        }
        updateItem(id, {
          renderedBlob: result.blob,
          renderedUrl: ownUrl(result.blob),
          warnings: uniqueWarnings([...inheritedWarnings, ...result.warnings]),
          width: result.width,
          height: result.height,
          status: "ready",
          progress: 0,
          recipe,
        });
      } catch (reason) {
        if (reason instanceof DOMException && reason.name === "AbortError") return false;
        updateItem(id, {
          status: "error",
          error: reason instanceof Error ? reason.message : "پردازش تصویر انجام نشد.",
        });
        return false;
      }
      return true;
    },
    [ownUrl, pageMode, updateItem],
  );

  const prepareSourceItem = useCallback(
    async (id: string) => {
      const item = itemsRef.current.find((candidate) => candidate.id === id);
      if (!item) return;
      preparationControllers.current.get(id)?.abort();
      const controller = new AbortController();
      preparationControllers.current.set(id, controller);
      updateItem(id, { status: "processing", error: undefined });
      let sanitizedSource: Blob;
      try {
        // Re-encoding strips EXIF/GPS and caps the retained editable source before persistence
        // or upload. Detection works on a smaller derivative of that canonical source.
        const sourceCanvas = await loadCanvas(item.sourceBlob, 4096);
        sanitizedSource = await canvasToJpeg(sourceCanvas);
        if (urlsRef.current.has(item.sourceUrl)) {
          URL.revokeObjectURL(item.sourceUrl);
          urlsRef.current.delete(item.sourceUrl);
        }
        updateItem(id, {
          sourceBlob: sanitizedSource,
          sourceUrl: ownUrl(sanitizedSource),
        });
      } catch {
        preparationControllers.current.delete(id);
        updateItem(id, {
          status: "error",
          error: "این تصویر قابل آماده‌سازی نیست؛ فایل دیگری را انتخاب کنید.",
        });
        return;
      }

      let recipe = item.recipe;
      const warnings: CaptureWarning[] = [];
      try {
        // Hashing uses a small main-thread canvas; page contour detection itself runs in the
        // dedicated 900px worker so a multi-photo import never monopolizes touch/input handling.
        const detectionCanvas = await loadCanvas(sanitizedSource, 640);
        const detectionContext = detectionCanvas.getContext("2d", { willReadFrequently: true });
        const fingerprint = detectionContext
          ? perceptualHash(
              detectionContext.getImageData(
                0,
                0,
                detectionCanvas.width,
                detectionCanvas.height,
              ).data,
              detectionCanvas.width,
              detectionCanvas.height,
            )
          : "";
        const duplicate = itemsRef.current.some(
          (candidate) =>
            candidate.id !== id &&
            candidate.fingerprint &&
            hashDistance(candidate.fingerprint, fingerprint) <= 4,
        );
        updateItem(id, { fingerprint: fingerprint || undefined });
        if (duplicate) warnings.push("duplicate");
        const detection = await detectCapturedPage(
          sanitizedSource,
          recipe.rotation,
          controller.signal,
        );
        recipe = { ...recipe, corners: cloneCorners(detection.corners) };
        if (!detection.detected) warnings.push("page-not-found");
      } catch (reason) {
        if (reason instanceof DOMException && reason.name === "AbortError") {
          preparationControllers.current.delete(id);
          return;
        }
        warnings.push("page-not-found");
      }
      await processItem(id, recipe, warnings, controller.signal);
      if (preparationControllers.current.get(id) === controller) {
        preparationControllers.current.delete(id);
      }
    },
    [ownUrl, processItem, updateItem],
  );

  const addBlobs = useCallback(
    async (blobs: Blob[], names?: string[]) => {
      setMessage(null);
      const available = MAX_BATCH - itemsRef.current.filter((item) => item.status !== "uploaded").length;
      if (available <= 0) {
        setMessage("در هر نوبت حداکثر ۴۰ عکس می‌توانید اضافه کنید.");
        return;
      }
      const accepted = blobs
        .map((blob, index) => ({ blob, name: names?.[index] ?? `page-${Date.now()}-${index + 1}.jpg` }))
        .filter(({ blob }) => blob.type.startsWith("image/") && blob.size <= MAX_FILE_BYTES)
        .slice(0, available);
      if (accepted.length < blobs.length) {
        setMessage("بعضی فایل‌ها تصویر نبودند، بیش از ۲۰ مگابایت بودند، یا از سقف ۴۰ عکس گذشتند.");
      }

      const queued = accepted.map<StudioItem>(({ blob, name }) => ({
        id: makeId(),
        name,
        sourceBlob: blob,
        sourceUrl: ownUrl(blob),
        recipe: normalizeCaptureRecipe(DEFAULT_CAPTURE_RECIPE),
        warnings: [],
        status: "processing",
        progress: 0,
        createdAt: Date.now(),
      }));
      setItems((current) => [...current, ...queued]);
      itemsRef.current = [...itemsRef.current, ...queued];

      // Sequential detection avoids holding several full-resolution OpenCV Mats at once.
      for (const item of queued) {
        await prepareSourceItem(item.id);
      }
    },
    [ownUrl, prepareSourceItem],
  );

  const chooseFiles = (files: FileList | null) => {
    if (!files?.length) return;
    const list = Array.from(files);
    void addBlobs(list, list.map((file) => file.name));
  };

  const removeItem = (id: string) => {
    preparationControllers.current.get(id)?.abort();
    preparationControllers.current.delete(id);
    const item = itemsRef.current.find((candidate) => candidate.id === id);
    if (item?.sourceUrl && urlsRef.current.has(item.sourceUrl)) {
      URL.revokeObjectURL(item.sourceUrl);
      urlsRef.current.delete(item.sourceUrl);
    }
    if (item?.renderedUrl && urlsRef.current.has(item.renderedUrl)) {
      URL.revokeObjectURL(item.renderedUrl);
      urlsRef.current.delete(item.renderedUrl);
    }
    setItems((current) => {
      const next = current.filter((candidate) => candidate.id !== id);
      itemsRef.current = next;
      return next;
    });
    setSelectedId((current) => (current === id ? null : current));
  };

  const moveItem = (id: string, delta: number) => {
    setItems((current) => {
      const from = current.findIndex((item) => item.id === id);
      if (from < 0) return current;
      const to = Math.max(0, Math.min(current.length - 1, from + delta));
      const next = moveCaptureItem(current, from, to);
      itemsRef.current = next;
      return next;
    });
  };

  const dropOn = (targetId: string) => {
    if (!dragId || dragId === targetId) return;
    setItems((current) => {
      const from = current.findIndex((item) => item.id === dragId);
      const to = current.findIndex((item) => item.id === targetId);
      const next = moveCaptureItem(current, from, to);
      itemsRef.current = next;
      return next;
    });
    setDragId(null);
  };

  const applyPresetToAll = async () => {
    for (const item of itemsRef.current) {
      if (item.status === "uploaded") continue;
      await processItem(item.id, { ...item.recipe, preset: batchPreset });
    }
  };

  const uploadOne = useCallback(
    async (item: StudioItem) => {
      if (!item.renderedBlob) {
        await prepareSourceItem(item.id);
        const prepared = itemsRef.current.find((candidate) => candidate.id === item.id);
        if (!prepared?.renderedBlob) return false;
        item = prepared;
      }
      updateItem(item.id, { status: "uploading", progress: 0, error: undefined });
      try {
        const result = initialPageId
          ? await replacePageRendition(
              initialPageId,
              item,
              pageMode,
              revisionRef.current,
              (progress) => updateItem(item.id, { progress }),
            )
          : await uploadPage(
              bookId,
              item,
              pageMode,
              revisionRef.current,
              (progress) => updateItem(item.id, { progress }),
            );
        if (result.contentRevision) revisionRef.current = result.contentRevision;
        else revisionRef.current += 1;
        updateItem(item.id, { status: "uploaded", progress: 100 });
        conflictItemIdRef.current = null;
        setConflictItemId(null);
        if (initialPageId) setDirty(false);
        if (initialPageId) dirtyRef.current = false;
        return true;
      } catch (reason) {
        if (reason instanceof UploadRequestError && reason.status === 409) {
          if (reason.currentRevision) revisionRef.current = reason.currentRevision;
          conflictItemIdRef.current = item.id;
          setConflictItemId(item.id);
        }
        updateItem(item.id, {
          status: "error",
          progress: 0,
          error: reason instanceof Error ? reason.message : "ارسال انجام نشد.",
        });
        return false;
      }
    },
    [bookId, initialPageId, pageMode, prepareSourceItem, updateItem],
  );

  const uploadAll = async () => {
    if (!navigator.onLine) {
      setMessage("این پیش‌نویس محفوظ است. برای افزودن صفحه‌ها به کتاب، به اینترنت وصل شوید.");
      return;
    }
    setUploadingAll(true);
    setMessage(null);
    let allSucceeded = true;
    for (const item of itemsRef.current) {
      if (item.status === "uploaded") continue;
      const succeeded = await uploadOne(item);
      allSucceeded = allSucceeded && succeeded;
      // Preserve card order across retries. Uploading later cards after one failure would append
      // them first, making a later retry land in the wrong position in the book.
      if (!succeeded) break;
    }
    setUploadingAll(false);
    await queryClient.invalidateQueries({ queryKey: qk.book(bookId) });
    await queryClient.invalidateQueries({ queryKey: qk.stories });
    if (allSucceeded) {
      if (!editMode) await clearCaptureDraft(bookId, pageMode);
      setDone(true);
    } else {
      if (!conflictItemIdRef.current) {
        setMessage("بعضی عکس‌ها ارسال نشدند. پیش‌نویس محفوظ است؛ روی «تلاش دوباره» بزنید.");
      }
    }
  };

  const recoverFromConflict = async () => {
    const conflictedId = conflictItemId;
    if (!conflictedId || editMode) return;
    setMessage(null);
    const refreshed = await refetchBook();
    if (refreshed.error || !refreshed.data) {
      setMessage("نسخهٔ تازهٔ کتاب دریافت نشد؛ اتصال را بررسی و دوباره تلاش کنید.");
      return;
    }
    revisionRef.current = refreshed.data.contentRevision;
    updateItem(conflictedId, { status: "ready", progress: 0, error: undefined });
    conflictItemIdRef.current = null;
    setConflictItemId(null);
    setMessage("نسخهٔ تازهٔ کتاب دریافت شد. ترتیب عکس‌ها را بازبینی و دوباره ارسال کنید.");
  };

  const discard = async () => {
    if (!editMode) await clearCaptureDraft(bookId, pageMode);
    setItems([]);
    setDiscardOpen(false);
    router.replace(`/parent/b/${bookId}`);
  };

  if (isLoading || !book || editLoading) {
    return (
      <Screen mode="parent">
        <Loading />
      </Screen>
    );
  }

  const selected = items.find((item) => item.id === selectedId);
  const pendingCount = items.filter((item) => item.status !== "uploaded").length;
  const readyCount = items.filter((item) => item.status === "ready").length;
  const busyCount = items.filter((item) => item.status === "processing" || item.status === "uploading").length;

  return (
    <Screen mode="parent" className="max-w-none!">
      <Header
        title={editMode ? "ویرایش دوبارهٔ صفحه" : "اسکن صفحه‌های کتاب"}
        back={<BackButton onClick={() => void returnToBook()} />}
        bordered
        action={
          <span className="hidden rounded-full bg-fill-2 px-3 py-2 text-[12px] font-bold text-muted-2 sm:inline-flex">
            {pageMode === "SINGLE_PAGE" ? "عکسِ تک‌صفحه" : "عکسِ دوصفحه‌ای"}
          </span>
        }
      />
      <Content className="mx-auto w-full max-w-[1120px] pb-32">
        <section className="mt-3 rounded-[24px] bg-surface p-4 shadow-soft sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h1 className="text-[19px] font-extrabold text-ink sm:text-[22px]">{book.name}</h1>
              <p className="mt-1 max-w-2xl text-[13px] leading-6 text-muted-2">
                {editMode
                  ? "برش، زاویه و حالت تصویر را از نسخهٔ اصلی تغییر دهید. جای صفحه و زمان‌های روایت دست‌نخورده می‌ماند."
                  : pageMode === "SINGLE_PAGE"
                  ? "از هر صفحه یک عکس بگیرید. برنامه لبه‌ها را صاف می‌کند و صفحه‌ها بعداً دوتادوتا کنار هم قرار می‌گیرند."
                  : "از دو صفحهٔ باز با هم عکس بگیرید. قاب بیرونی و خط عطف وسط را می‌توانید جداگانه تنظیم کنید."}
              </p>
            </div>
            {!editMode ? <div className="grid grid-cols-2 gap-2 sm:flex">
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="flex min-h-12 items-center justify-center gap-2 rounded-[15px] bg-accent-2 px-4 text-[14px] font-bold text-white shadow-cta"
              >
                <Camera className="h-5 w-5" />
                دوربین زنده
              </button>
              <button
                type="button"
                onClick={() => galleryRef.current?.click()}
                className="flex min-h-12 items-center justify-center gap-2 rounded-[15px] bg-fill-2 px-4 text-[14px] font-bold text-tag-text"
              >
                <Images className="h-5 w-5" />
                گالری
              </button>
            </div> : null}
          </div>
          <input
            ref={galleryRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(event) => {
              chooseFiles(event.currentTarget.files);
              event.currentTarget.value = "";
            }}
          />
          <input
            ref={deviceCameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(event) => {
              chooseFiles(event.currentTarget.files);
              event.currentTarget.value = "";
            }}
          />
        </section>

        {restored ? (
          <Banner tone="info" className="mt-3 flex items-center gap-2">
            <Save className="h-5 w-5 shrink-0" />
            پیش‌نویس قبلی روی همین دستگاه بازیابی شد.
          </Banner>
        ) : null}
        {message ? <Banner className="mt-3">{message}</Banner> : null}
        {conflictItemId ? (
          <div role="alert" className="mt-3 rounded-[18px] border border-amber-300 bg-amber-50 p-4 text-amber-950">
            <p className="font-extrabold">کتاب هم‌زمان در جای دیگری تغییر کرده است.</p>
            <p className="mt-1 text-[12px] leading-6">
              {editMode
                ? "برای جلوگیری از بازنویسی تغییرهای تازه، این نسخه خودکار ذخیره نمی‌شود. نسخهٔ تازهٔ صفحه را باز کنید."
                : "پیش‌نویس شما محفوظ است. ابتدا نسخهٔ تازهٔ کتاب را بگیرید و ترتیب را بازبینی کنید."}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {editMode ? (
                <>
                  <button type="button" onClick={() => setLeaveOpen(true)} className="min-h-12 rounded-full bg-surface px-4 text-[13px] font-bold">بازگشت به کتاب</button>
                  <button type="button" onClick={() => { dirtyRef.current = false; window.location.reload(); }} className="min-h-12 rounded-full bg-amber-800 px-4 text-[13px] font-bold text-white">بازکردن نسخهٔ تازه</button>
                </>
              ) : (
                <button type="button" onClick={() => void recoverFromConflict()} className="min-h-12 rounded-full bg-amber-800 px-4 text-[13px] font-bold text-white">دریافت نسخهٔ تازه</button>
              )}
            </div>
          </div>
        ) : null}
        {done ? (
          <div className="mt-3 rounded-[20px] bg-emerald-50 p-4 text-emerald-800">
            <div className="flex flex-wrap items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-emerald-600 text-white"><Check className="h-6 w-6" /></span>
              <div className="min-w-0 flex-1">
                <p className="font-extrabold">{editMode ? "اصلاح صفحه ذخیره شد." : "همهٔ صفحه‌ها به کتاب اضافه شدند."}</p>
                <p className="mt-0.5 text-[12px]">{editMode ? "هویت، جای صفحه و زمان‌بندی روایت تغییری نکرده است." : "در صفحهٔ کتاب می‌توانید جفت‌ها و ترتیب نهایی را ببینید."}</p>
              </div>
              <button type="button" onClick={() => router.replace(`/parent/b/${bookId}`)} className="min-h-11 rounded-full bg-emerald-700 px-4 text-[13px] font-bold text-white">بازگشت به کتاب</button>
            </div>
          </div>
        ) : null}

        <section className="mt-4 rounded-[24px] bg-surface p-4 shadow-soft sm:p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-[17px] font-extrabold text-ink sm:text-[19px]">
                {editMode ? "نسخهٔ اصلاح‌شده" : "عکس‌های این نوبت"} <span className="text-muted">(<Num>{items.length}</Num>)</span>
              </h2>
              <p className="mt-1 text-[12px] leading-6 text-muted">
                {editMode ? "برای بازکردن ابزار برش و بهبود، روی مداد بزنید." : "ترتیب کارت‌ها همان ترتیب اضافه‌شدن به کتاب است. پیش‌نویس به‌طور خودکار روی این دستگاه ذخیره می‌شود."}
              </p>
            </div>
            {items.length > 0 && !editMode ? (
              <div className="flex items-center gap-2">
                <select
                  value={batchPreset}
                  onChange={(event) => setBatchPreset(event.currentTarget.value as CapturePreset)}
                  className="min-h-11 rounded-[13px] border border-field-border bg-surface px-3 text-[12px] font-bold text-ink"
                  aria-label="حالت بهبود برای همه"
                >
                  {(["auto", "original", "color", "clear", "bw"] as CapturePreset[]).map((preset) => (
                    <option key={preset} value={preset}>{capturePresetLabel(preset)}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void applyPresetToAll()}
                  disabled={busyCount > 0}
                  className="flex min-h-11 items-center gap-2 rounded-[13px] bg-fill-2 px-3 text-[12px] font-bold text-tag-text disabled:opacity-45"
                >
                  <Sparkles className="h-4 w-4" />
                  اعمال به همه
                </button>
              </div>
            ) : null}
          </div>

          {items.length === 0 && editMode ? (
            <div className="flex min-h-48 flex-col items-center justify-center rounded-[20px] bg-danger-bg p-5 text-center text-danger-text">
              <AlertTriangle className="mb-2 h-8 w-8" />
              <p className="font-bold">صفحه برای ویرایش باز نشد.</p>
              <button type="button" onClick={() => router.replace(`/parent/b/${bookId}`)} className="mt-3 min-h-11 rounded-full bg-surface px-4 text-[13px] font-bold">بازگشت به کتاب</button>
            </div>
          ) : items.length === 0 ? (
            <button
              type="button"
              onClick={() => setCameraOpen(true)}
              className="flex min-h-64 w-full flex-col items-center justify-center gap-3 rounded-[20px] border-2 border-dashed border-field-border bg-cream/30 px-6 text-center transition hover:bg-cream/60"
            >
              <span className="grid h-16 w-16 place-items-center rounded-full bg-fill-2 text-accent-2"><ImagePlus className="h-8 w-8" /></span>
              <span className="text-[16px] font-extrabold text-ink">اولین صفحه را عکس بگیرید</span>
              <span className="max-w-md text-[12px] leading-6 text-muted">می‌توانید یک‌باره چند عکس از گالری هم انتخاب کنید. اگر صفحه را ترک کنید، عکس‌های آماده‌نشده از بین نمی‌روند.</span>
            </button>
          ) : (
            <div className={clsx("grid gap-3", editMode ? "mx-auto max-w-sm grid-cols-1" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5")}>
              {items.map((item, index) => (
                <article
                  key={item.id}
                  draggable={!editMode && item.status !== "uploading"}
                  onDragStart={() => setDragId(item.id)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => dropOn(item.id)}
                  onDragEnd={() => setDragId(null)}
                  className={clsx("overflow-hidden rounded-[18px] border bg-cream/25 transition", dragId === item.id ? "border-accent-2 opacity-55" : "border-hairline")}
                >
                  <div className={clsx("relative overflow-hidden bg-fill-2", pageMode === "DOUBLE_SPREAD" ? "aspect-[2/1]" : "aspect-[3/4]")}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.renderedUrl ?? item.sourceUrl} alt={`صفحهٔ ${index + 1}`} className="h-full w-full object-contain" />
                    {item.status === "processing" || item.status === "uploading" ? (
                      <div role="status" className="absolute inset-0 grid place-items-center bg-black/48 text-white backdrop-blur-[1px]">
                        <div className="text-center"><Loader2 className="mx-auto h-7 w-7 animate-spin" /><p className="mt-2 text-[11px] font-bold">{statusLabel(item)}</p></div>
                      </div>
                    ) : null}
                    {item.status === "uploaded" ? <span className="absolute left-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-emerald-600 text-white shadow"><Check className="h-4 w-4" /></span> : null}
                    {item.warnings.length > 0 ? <span role="img" aria-label={captureWarningLabel(item.warnings[0])} title={captureWarningLabel(item.warnings[0])} className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-amber-300 text-amber-950 shadow"><AlertTriangle className="h-4 w-4" /></span> : null}
                    <span className="fa-num absolute bottom-2 right-2 rounded-full bg-black/62 px-2 py-1 text-[10px] font-bold text-white">{index + 1}</span>
                  </div>
                  <div className="p-2.5">
                    <div className="mb-2 flex items-center gap-1.5">
                      <GripVertical className="h-4 w-4 shrink-0 text-muted" />
                      <p aria-live="polite" className={clsx("min-w-0 flex-1 truncate text-[10px] font-bold", item.status === "error" ? "text-danger-text" : item.status === "uploaded" ? "text-emerald-700" : "text-muted-2")}>{item.error ?? statusLabel(item)}</p>
                    </div>
                    {item.status === "uploading" ? <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-fill-3"><div className="h-full rounded-full bg-accent-2 transition-[width]" style={{ width: `${item.progress}%` }} /></div> : null}
                    <div className={clsx("grid gap-1", editMode ? "grid-cols-1" : "grid-cols-4")}>
                      {!editMode ? <>
                      <button type="button" onClick={() => moveItem(item.id, -1)} disabled={index === 0 || item.status === "uploading"} aria-label="انتقال به قبل" className="grid h-12 min-h-12 min-w-0 place-items-center rounded-[10px] bg-fill-2 disabled:opacity-25"><ArrowRight className="h-4 w-4" /></button>
                      <button type="button" onClick={() => moveItem(item.id, 1)} disabled={index === items.length - 1 || item.status === "uploading"} aria-label="انتقال به بعد" className="grid h-12 min-h-12 min-w-0 place-items-center rounded-[10px] bg-fill-2 disabled:opacity-25"><ArrowLeft className="h-4 w-4" /></button>
                      </> : null}
                      <button type="button" onClick={() => setSelectedId(item.id)} disabled={item.status === "uploading" || item.status === "uploaded"} aria-label="ویرایش صفحه" className="grid h-12 min-h-12 min-w-0 place-items-center rounded-[10px] bg-fill-2 text-accent-2 disabled:opacity-25"><Pencil className="h-4 w-4" /></button>
                      {!editMode ?
                      <button type="button" onClick={() => removeItem(item.id)} disabled={item.status === "uploading" || item.status === "uploaded"} aria-label="حذف صفحه" className="grid h-12 min-h-12 min-w-0 place-items-center rounded-[10px] bg-danger-bg text-danger-text disabled:opacity-25"><Trash2 className="h-4 w-4" /></button>
                      : null}
                    </div>
                    {item.status === "error" && conflictItemId !== item.id ? (
                      <button type="button" onClick={() => void (item.renderedBlob ? uploadOne(item) : prepareSourceItem(item.id))} className="mt-2 flex min-h-12 w-full items-center justify-center gap-1.5 rounded-[10px] bg-danger-bg text-[11px] font-bold text-danger-text"><RefreshCw className="h-3.5 w-3.5" />تلاش دوباره</button>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </Content>

      {items.length > 0 && !done ? (
        <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-surface/95 px-4 pb-[max(.8rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_30px_rgba(70,59,49,.12)] backdrop-blur">
          <div className="mx-auto grid max-w-[1080px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 sm:gap-3">
            <button type="button" onClick={() => editMode ? void returnToBook() : setDiscardOpen(true)} disabled={uploadingAll} className="min-h-12 rounded-full border border-danger-text px-3 text-[12px] font-bold text-danger-text disabled:opacity-40 sm:px-4 sm:text-[13px]">{editMode ? "انصراف" : "حذف پیش‌نویس"}</button>
            <div className="hidden min-w-0 flex-1 sm:block">
              <p className="text-[12px] font-bold text-ink">{editMode ? "صفحه آمادهٔ ذخیره است" : <><Num>{readyCount}</Num> آماده · <Num>{pendingCount}</Num> باقی‌مانده</>}</p>
              <p className="truncate text-[10px] text-muted">{editMode ? "این تغییر، زمان‌بندی روایت را باطل نمی‌کند." : "ارسال به ترتیب کارت‌ها انجام می‌شود."}</p>
            </div>
            <button
              type="button"
              onClick={() => void uploadAll()}
              disabled={uploadingAll || busyCount > 0 || pendingCount === 0 || Boolean(conflictItemId)}
              className="flex min-h-13 items-center gap-2 rounded-full bg-accent-2 px-4 text-[13px] font-extrabold text-white shadow-cta disabled:opacity-45 sm:px-5 sm:text-[14px]"
            >
              {!online ? <WifiOff className="h-5 w-5" /> : uploadingAll ? <Loader2 className="h-5 w-5 animate-spin" /> : <CloudUpload className="h-5 w-5" />}
              {uploadingAll ? "در حال ذخیره…" : editMode ? "ذخیرهٔ صفحه" : "افزودن به کتاب"}
            </button>
          </div>
        </footer>
      ) : null}

      {cameraOpen ? (
        <CameraSession
          pageMode={pageMode}
          capturedCount={items.length}
          onCapture={(blob) => addBlobs([blob])}
          onGallery={() => deviceCameraRef.current?.click()}
          onClose={() => setCameraOpen(false)}
        />
      ) : null}

      {selected ? (
        <CapturePageEditor
          item={selected}
          pageMode={pageMode}
          onCancel={() => setSelectedId(null)}
          onSave={async (recipe) => {
            await processItem(selected.id, recipe);
            const processed = itemsRef.current.find((item) => item.id === selected.id);
            if (processed?.status === "ready") {
              if (editMode) {
                dirtyRef.current = true;
                setDirty(true);
              }
              setSelectedId(null);
            }
          }}
        />
      ) : null}

      <ConfirmDialog
        open={discardOpen}
        title="حذف پیش‌نویس عکس‌ها؟"
        message="عکس‌هایی که هنوز به کتاب اضافه نشده‌اند از این دستگاه پاک می‌شوند."
        onCancel={() => setDiscardOpen(false)}
        onConfirm={() => void discard()}
      />
      <ConfirmDialog
        open={leaveOpen}
        title="تغییرهای ذخیره‌نشده کنار گذاشته شوند؟"
        message="اصلاح این صفحه هنوز در کتاب ذخیره نشده است. با خروج، همین تغییرها از بین می‌روند."
        confirmLabel="خروج بدون ذخیره"
        onCancel={() => setLeaveOpen(false)}
        onConfirm={() => {
          dirtyRef.current = false;
          setDirty(false);
          setLeaveOpen(false);
          router.replace(`/parent/b/${bookId}`);
        }}
      />
    </Screen>
  );
}
