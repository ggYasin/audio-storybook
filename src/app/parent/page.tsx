"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X, Users, SlidersHorizontal, Layers } from "lucide-react";
import { Screen, Content, Header, Loading, Row, TagButton, CTAButton, BottomBar } from "@/components/ui";
import { EmptyState, ConfirmDialog } from "@/components/overlays";
import { Num } from "@/components/forms";
import { GroupFormSheet } from "@/components/GroupFormSheet";
import { useGroups, useCreateGroup, useUpdateGroup, useDeleteGroup } from "@/lib/hooks";
import { themeGradient } from "@/lib/themes";
import { t } from "@/lib/strings";
import type { GroupDTO } from "@/lib/types";

/** B1 · Dashboard. Calm parent palette. Group rows with edit/delete, add CTA, راوی‌ها | تنظیمات. */
export default function DashboardPage() {
  const router = useRouter();
  const { data: groups, isLoading } = useGroups();
  const createGroup = useCreateGroup();
  const updateGroup = useUpdateGroup();
  const deleteGroup = useDeleteGroup();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<GroupDTO | null>(null);
  const [deleting, setDeleting] = useState<GroupDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setError(null);
    setFormOpen(true);
  };
  const openEdit = (group: GroupDTO) => {
    setEditing(group);
    setError(null);
    setFormOpen(true);
  };

  const submit = async (data: { name: string; theme: string }) => {
    setError(null);
    try {
      if (editing) await updateGroup.mutateAsync({ id: editing.id, ...data });
      else await createGroup.mutateAsync(data);
      setFormOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : t.genericError);
    }
  };

  return (
    <Screen mode="parent">
      <Header
        title={t.parentMode}
        action={
          <button
            onClick={() => router.push("/")}
            className="flex items-center gap-1 rounded-pill bg-surface px-3 py-1.5 text-[14px] font-bold text-ink shadow-soft"
          >
            {t.exit}
            <X className="h-4 w-4" />
          </button>
        }
        bordered
      />

      <Content>
        <p className="mb-3 mt-1 text-[15px] font-bold text-muted-2">{t.groups}</p>
        {isLoading ? (
          <Loading />
        ) : !groups || groups.length === 0 ? (
          <EmptyState
            icon={<Layers className="h-11 w-11" />}
            title={t.emptyNoGroups}
            hint={t.emptyNoGroupsHint}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {groups.map((group) => (
              <Row key={group.id} onClick={() => router.push(`/parent/g/${group.id}`)}>
                <div
                  className="h-12 w-12 shrink-0 rounded-[14px] shadow-soft"
                  style={
                    group.artUrl
                      ? { backgroundImage: `url(${group.artUrl})`, backgroundSize: "cover" }
                      : { backgroundImage: themeGradient(group.theme) }
                  }
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[16px] font-bold text-ink">{group.name}</p>
                  <p className="text-[13px] text-muted">
                    <Num>{group.bookCount}</Num> {t.book}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2" onClick={(e) => e.stopPropagation()}>
                  <TagButton onClick={() => openEdit(group)}>{t.edit}</TagButton>
                  <TagButton danger onClick={() => setDeleting(group)}>
                    {t.delete}
                  </TagButton>
                </div>
              </Row>
            ))}
          </div>
        )}

        <div className="mt-4">
          <CTAButton onClick={openCreate}>
            <Plus className="h-5 w-5" />
            {t.addGroup}
          </CTAButton>
        </div>
      </Content>

      {/* Pinned two-up: راوی‌ها | تنظیمات */}
      <BottomBar>
        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={() => router.push("/parent/readers")}
            className="flex h-[52px] items-center justify-center gap-2 rounded-pill bg-surface font-bold text-ink shadow-soft active:scale-[0.99]"
          >
            <Users className="h-5 w-5" />
            {t.readers}
          </button>
          <button
            onClick={() => router.push("/parent/settings")}
            className="flex h-[52px] items-center justify-center gap-2 rounded-pill bg-surface font-bold text-ink shadow-soft active:scale-[0.99]"
          >
            <SlidersHorizontal className="h-5 w-5" />
            {t.settings}
          </button>
        </div>
      </BottomBar>

      <GroupFormSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        initial={editing}
        onSubmit={submit}
        saving={createGroup.isPending || updateGroup.isPending}
        error={error}
      />

      <ConfirmDialog
        open={!!deleting}
        title={t.deleteGroupTitle}
        message={
          <>
            «{deleting?.name}» {t.deleteForever}
          </>
        }
        loading={deleteGroup.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await deleteGroup.mutateAsync(deleting.id);
          setDeleting(null);
        }}
      />
    </Screen>
  );
}
