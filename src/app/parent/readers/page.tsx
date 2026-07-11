"use client";

import { useState } from "react";
import { Plus, Users } from "lucide-react";
import { Screen, Content, Header, BackButton, Loading, Row, TagButton, CTAButton, Avatar, BottomBar } from "@/components/ui";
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
    <Screen mode="parent">
      <Header title={t.readers} back={<BackButton href="/parent" />} bordered />
      <Content>
        {isLoading ? (
          <Loading />
        ) : !readers || readers.length === 0 ? (
          <EmptyState icon={<Users className="h-11 w-11" />} title={t.emptyNoReaders} hint={t.emptyNoReadersHint} />
        ) : (
          <div className="flex flex-col gap-3 pt-1">
            {readers.map((reader) => (
              <Row key={reader.id}>
                <Avatar src={reader.photoUrl} name={reader.name} size={52} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[16px] font-bold text-ink">{reader.name}</p>
                  <p className="text-[13px] text-muted">
                    <Num>{reader.readingCount}</Num> {t.reading}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <TagButton
                    onClick={() => {
                      setEditing(reader);
                      setError(null);
                      setFormOpen(true);
                    }}
                  >
                    {t.edit}
                  </TagButton>
                  <TagButton
                    danger
                    onClick={() => {
                      setDeleteError(null);
                      setDeleting(reader);
                    }}
                  >
                    {t.delete}
                  </TagButton>
                </div>
              </Row>
            ))}
          </div>
        )}
      </Content>

      <BottomBar>
        <CTAButton
          onClick={() => {
            setEditing(null);
            setError(null);
            setFormOpen(true);
          }}
        >
          <Plus className="h-5 w-5" />
          {t.addReader}
        </CTAButton>
      </BottomBar>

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
