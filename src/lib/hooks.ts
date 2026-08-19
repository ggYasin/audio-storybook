"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiJson, apiForm } from "./client";
import type {
  BookDetailDTO,
  BookSummaryDTO,
  ContinueStoryDTO,
  GroupDTO,
  PlaybackProgressInput,
  ReaderDTO,
  ReadingDetailDTO,
  StoryLibraryItemDTO,
} from "./types";

/** Query-key registry. */
export const qk = {
  groups: ["groups"] as const,
  stories: ["stories"] as const,
  group: (id: string) => ["group", id] as const,
  book: (id: string) => ["book", id] as const,
  readers: ["readers"] as const,
  reading: (id: string) => ["reading", id] as const,
  continueStory: (readingId?: string) => ["continue-story", readingId ?? "latest"] as const,
};

// --- Groups ---

export function useGroups() {
  return useQuery({ queryKey: qk.groups, queryFn: () => apiGet<GroupDTO[]>("/api/groups") });
}

export function useGroupWithBooks(id: string) {
  return useQuery({
    queryKey: qk.group(id),
    queryFn: () => apiGet<{ group: GroupDTO; books: BookSummaryDTO[] }>(`/api/groups/${id}`),
    enabled: !!id,
  });
}

export function useCreateGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; theme?: string }) =>
      apiJson<GroupDTO>("/api/groups", "POST", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.groups }),
  });
}

export function useUpdateGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; theme?: string }) =>
      apiJson<GroupDTO>(`/api/groups/${id}`, "PATCH", body),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: qk.groups });
      qc.invalidateQueries({ queryKey: qk.group(v.id) });
    },
  });
}

export function useDeleteGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiJson(`/api/groups/${id}`, "DELETE"),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.groups }),
  });
}

// --- Books ---

export function useStoryLibrary() {
  return useQuery({
    queryKey: qk.stories,
    queryFn: () => apiGet<StoryLibraryItemDTO[]>("/api/books"),
  });
}

export function useBook(id: string) {
  return useQuery({
    queryKey: qk.book(id),
    queryFn: () => apiGet<BookDetailDTO>(`/api/books/${id}`),
    enabled: !!id,
  });
}

export function useCreateBook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      name: string;
      description?: string;
      groupId?: string;
      pageMode: "SINGLE_PAGE" | "DOUBLE_SPREAD";
    }) =>
      apiJson<BookDetailDTO>("/api/books", "POST", body),
    onSuccess: (book) => {
      qc.invalidateQueries({ queryKey: qk.group(book.groupId) });
      qc.invalidateQueries({ queryKey: qk.groups });
      qc.invalidateQueries({ queryKey: qk.stories });
    },
  });
}

export function useUpdateBook(groupId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: {
      id: string;
      name?: string;
      description?: string;
      expectedRevision?: number;
    }) =>
      apiJson<BookDetailDTO>(`/api/books/${id}`, "PATCH", body),
    onSuccess: (book) => {
      qc.invalidateQueries({ queryKey: qk.book(book.id) });
      qc.invalidateQueries({ queryKey: qk.stories });
      if (groupId) qc.invalidateQueries({ queryKey: qk.group(groupId) });
    },
  });
}

export function useDeleteBook(groupId?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiJson(`/api/books/${id}`, "DELETE"),
    onSuccess: () => {
      if (groupId) qc.invalidateQueries({ queryKey: qk.group(groupId) });
      qc.invalidateQueries({ queryKey: qk.groups });
      qc.invalidateQueries({ queryKey: qk.stories });
    },
  });
}

export function useUploadCover() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      file,
      expectedRevision,
    }: {
      id: string;
      file: File;
      expectedRevision?: number;
    }) => {
      const fd = new FormData();
      fd.append("file", file);
      if (expectedRevision !== undefined) {
        fd.append("expectedRevision", String(expectedRevision));
      }
      return apiForm<BookDetailDTO>(`/api/books/${id}/cover`, fd);
    },
    onSuccess: (book) => {
      qc.invalidateQueries({ queryKey: qk.book(book.id) });
      qc.invalidateQueries({ queryKey: qk.stories });
    },
  });
}

export function useAddPages() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, files }: { id: string; files: File[] }) => {
      const fd = new FormData();
      files.forEach((f) => fd.append("files", f));
      return apiForm<BookDetailDTO>(`/api/books/${id}/pages`, fd);
    },
    onSuccess: (book) => {
      qc.invalidateQueries({ queryKey: qk.book(book.id) });
      qc.invalidateQueries({ queryKey: qk.stories });
    },
  });
}

export function useReorderPages() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      order,
      expectedRevision,
    }: {
      id: string;
      order: string[];
      expectedRevision?: number;
    }) =>
      apiJson<BookDetailDTO>(`/api/books/${id}/layout`, "PATCH", {
        order,
        expectedRevision,
      }),
    onSuccess: (book) => qc.invalidateQueries({ queryKey: qk.book(book.id) }),
    onError: (_error, variables) =>
      qc.invalidateQueries({ queryKey: qk.book(variables.id) }),
  });
}

export function useAddBlankPage(bookId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      beforePageId,
      expectedRevision,
    }: {
      beforePageId?: string | null;
      expectedRevision?: number;
    }) =>
      apiJson<BookDetailDTO>(`/api/books/${bookId}/blanks`, "POST", {
        beforePageId: beforePageId ?? null,
        expectedRevision,
      }),
    onSuccess: (book) => {
      qc.setQueryData(qk.book(bookId), book);
      qc.invalidateQueries({ queryKey: qk.stories });
    },
    onError: () => qc.invalidateQueries({ queryKey: qk.book(bookId) }),
  });
}

export function usePublishBook(bookId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (expectedRevision?: number) =>
      apiJson<BookDetailDTO>(`/api/books/${bookId}/publish`, "POST", {
        expectedRevision,
      }),
    onSuccess: (book) => {
      qc.setQueryData(qk.book(bookId), book);
      qc.invalidateQueries({ queryKey: qk.stories });
      qc.invalidateQueries({ queryKey: qk.groups });
    },
  });
}

export function useDeletePage(bookId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      pageId,
      expectedRevision,
    }: {
      pageId: string;
      expectedRevision?: number;
    }) =>
      apiJson(
        `/api/pages/${pageId}${
          expectedRevision === undefined
            ? ""
            : `?expectedRevision=${encodeURIComponent(String(expectedRevision))}`
        }`,
        "DELETE",
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.book(bookId) });
      qc.invalidateQueries({ queryKey: qk.stories });
    },
    onError: () => qc.invalidateQueries({ queryKey: qk.book(bookId) }),
  });
}

// --- Readers ---

export function useReaders() {
  return useQuery({ queryKey: qk.readers, queryFn: () => apiGet<ReaderDTO[]>("/api/readers") });
}

export function useCreateReader() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ name, file }: { name: string; file?: File | null }) => {
      const fd = new FormData();
      fd.append("name", name);
      if (file) fd.append("file", file);
      return apiForm<ReaderDTO>("/api/readers", fd);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.readers }),
  });
}

export function useUpdateReader() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name, file }: { id: string; name?: string; file?: File | null }) => {
      const fd = new FormData();
      if (name) fd.append("name", name);
      if (file) fd.append("file", file);
      return apiForm<ReaderDTO>(`/api/readers/${id}`, fd, "PATCH");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.readers }),
  });
}

export function useDeleteReader() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiJson(`/api/readers/${id}`, "DELETE"),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.readers }),
  });
}

// --- Readings ---

export function useReading(id: string) {
  return useQuery({
    queryKey: qk.reading(id),
    queryFn: () => apiGet<ReadingDetailDTO>(`/api/readings/${id}`),
    enabled: !!id,
  });
}

export function useCreateReading(bookId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (
      data:
        | FormData
        | {
            bookId: string;
            readerId: string;
            durationSec: number;
            syncPoints: unknown[];
            cues?: { spreadId: string; timeSec: number }[];
            audioPath?: string;
          },
    ) => {
      if (data instanceof FormData) {
        return apiForm<ReadingDetailDTO>("/api/readings", data);
      }
      return apiJson<ReadingDetailDTO>("/api/readings", "POST", data);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.book(bookId) });
      qc.invalidateQueries({ queryKey: qk.stories });
    },
  });
}

export function useUpdateReading(bookId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...body
    }: {
      id: string;
      readerId?: string;
      durationSec?: number;
      syncPoints?: { pageIndex: number; timeSec: number }[];
    }) => apiJson<ReadingDetailDTO>(`/api/readings/${id}`, "PATCH", body),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: qk.book(bookId) });
      qc.invalidateQueries({ queryKey: qk.stories });
      qc.invalidateQueries({ queryKey: qk.reading(r.id) });
    },
  });
}

export function useSaveReadingCues(bookId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      cues,
      durationSec,
      expectedRevision,
    }: {
      id: string;
      cues: { spreadId: string; timeSec: number }[];
      durationSec?: number;
      expectedRevision?: number;
    }) =>
      apiJson<ReadingDetailDTO>(`/api/readings/${id}/cues`, "PUT", {
        cues,
        durationSec,
        expectedRevision,
      }),
    onSuccess: (reading) => {
      qc.setQueryData(qk.reading(reading.id), reading);
      qc.invalidateQueries({ queryKey: qk.book(bookId) });
      qc.invalidateQueries({ queryKey: qk.stories });
    },
  });
}

export function usePublishReading(bookId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, expectedRevision }: { id: string; expectedRevision?: number }) =>
      apiJson<ReadingDetailDTO>(`/api/readings/${id}/publish`, "POST", {
        expectedRevision,
      }),
    onSuccess: (reading) => {
      qc.setQueryData(qk.reading(reading.id), reading);
      qc.invalidateQueries({ queryKey: qk.book(bookId) });
      qc.invalidateQueries({ queryKey: qk.stories });
    },
  });
}

export function useRetrimReading(bookId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, fd }: { id: string; fd: FormData }) =>
      apiForm<ReadingDetailDTO>(`/api/readings/${id}/retrim`, fd),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: qk.book(bookId) });
      qc.invalidateQueries({ queryKey: qk.reading(r.id) });
    },
  });
}

export function useDeleteReading(bookId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiJson(`/api/readings/${id}`, "DELETE"),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.book(bookId) });
      qc.invalidateQueries({ queryKey: qk.stories });
    },
  });
}

// --- Automatic kid progress ---

export function useContinueStory(readingId?: string) {
  return useQuery({
    queryKey: qk.continueStory(readingId),
    queryFn: () =>
      apiGet<ContinueStoryDTO | null>(
        readingId
          ? `/api/progress?readingId=${encodeURIComponent(readingId)}`
          : "/api/progress",
      ),
  });
}

export function useSavePlaybackProgress() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PlaybackProgressInput) =>
      apiJson<{
        saved: true;
        positionSec: number;
        pageIndex: number;
        completed: boolean;
        updatedAt: string;
      }>(
        "/api/progress",
        "PUT",
        body,
      ),
    onSuccess: () => {
      // Home is normally not mounted while listening; mark its shortcut stale for return.
      qc.invalidateQueries({ queryKey: ["continue-story"], refetchType: "none" });
    },
  });
}
