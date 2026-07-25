"use client";

import { useState } from "react";
import { Plus, Users } from "lucide-react";
import { Screen, Content, Header, BackButton, Loading, CTAButton, Avatar } from "@/components/ui";
import { EmptyState, ConfirmDialog } from "@/components/overlays";
import { Num } from "@/components/forms";
import { ReaderFormSheet } from "@/components/ReaderFormSheet";
import { useReaders, useCreateReader, useUpdateReader, useDeleteReader } from "@/lib/hooks";
import { t } from "@/lib/strings";
import type { ReaderDTO } from "@/lib/types";

/** B6 · Reader profiles. List of avatar + name + edit/delete, with an add CTA. */
export default function ReadersPage() {
  const { data: readers, isLoading } = useReaders();
  const createReader = useCreateReader();
  const updateReader = useUpdateReader();
  const deleteReader = useDeleteReader();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ReaderDTO | null>(null);
  const [deleting, setDeleting] = useState<ReaderDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const submit = async (data: { name: string; file: File | null }) => {
    setError(null);
    try {
      if (editing) await updateReader.mutateAsync({ id: editing.id, ...data });
      else await createReader.mutateAsync(data);
      setFormOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.genericError);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteError(null);
    try {
      await deleteReader.mutateAsync(deleting.id);
      setDeleting(null);
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : t.genericError);
    }
  };

  return (
    <Screen mode="parent" className="max-w-none!">
      <Header
        title={t.readers}
        back={<BackButton href="/parent" />}
        action={
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setError(null);
              setFormOpen(true);
            }}
            className="flex min-h-11 items-center gap-2 rounded-pill bg-accent-2 px-4 text-[14px] font-bold text-white shadow-cta"
          >
            <Plus className="h-5 w-5" />
            <span className="hidden sm:inline">{t.addReader}</span>
          </button>
        }
        bordered
      />
      <Content className="mx-auto w-full max-w-[980px] pb-10">
        <p className="mb-4 mt-2 text-[14px] leading-7 text-muted-2">
          راوی‌ها همان چهره‌هایی هستند که کودک هنگام انتخاب صدای قصه می‌بیند.
        </p>
        {isLoading ? (
          <Loading />
        ) : !readers || readers.length === 0 ? (
          <EmptyState
            icon={<Users className="h-11 w-11" />}
            title={t.emptyNoReaders}
            hint={t.emptyNoReadersHint}
            action={
              <CTAButton
                onClick={() => {
                  setEditing(null);
                  setError(null);
                  setFormOpen(true);
                }}
                className="px-7"
              >
                <Plus className="h-5 w-5" />
                {t.addReader}
              </CTAButton>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {readers.map((reader) => (
              <article key={reader.id} className="rounded-[22px] bg-surface p-4 shadow-soft">
                <div className="flex items-center gap-3">
                  <Avatar src={reader.photoUrl} name={reader.name} size={64} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[17px] font-extrabold text-ink">{reader.name}</p>
                  <p className="text-[13px] text-muted">
                    <Num>{reader.readingCount}</Num> {t.reading}
                  </p>
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(reader);
                      setError(null);
                      setFormOpen(true);
                    }}
                    className="min-h-11 rounded-[13px] bg-tag-bg px-3 text-[13px] font-bold text-tag-text transition active:scale-[0.98]"
                  >
                    {t.edit}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setDeleting(reader);
                    }}
                    className="min-h-11 rounded-[13px] bg-danger-bg px-3 text-[13px] font-bold text-danger-text transition active:scale-[0.98]"
                  >
                    {t.delete}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </Content>

      <ReaderFormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        initial={editing}
        onSubmit={submit}
        saving={createReader.isPending || updateReader.isPending}
        error={error}
      />

      <ConfirmDialog
        open={!!deleting}
        title={t.deleteReaderTitle}
        message={
          deleteError ? (
            <span className="text-danger-text">{deleteError}</span>
          ) : (
            <>
              «{deleting?.name}» {t.deleteForever}
            </>
          )
        }
        loading={deleteReader.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </Screen>
  );
}
