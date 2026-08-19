"use client";

import { use } from "react";
import { PageCaptureStudio } from "@/components/capture/PageCaptureStudio";

export default function BookCapturePage({
  params,
  searchParams,
}: {
  params: Promise<{ bookId: string }>;
  searchParams: Promise<{ pageId?: string }>;
}) {
  const { bookId } = use(params);
  const { pageId } = use(searchParams);
  return <PageCaptureStudio bookId={bookId} initialPageId={pageId} />;
}
