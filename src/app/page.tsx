"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Settings, BookOpen } from "lucide-react";
import { Screen, Content, Loading } from "@/components/ui";
import { EmptyState } from "@/components/overlays";
import { Num } from "@/components/forms";
import { ParentGate } from "@/components/ParentGate";
import { InstallPrompt } from "@/components/InstallPrompt";
import { useGroups } from "@/lib/hooks";
import { themeGradient } from "@/lib/themes";
import { t } from "@/lib/strings";
import type { GroupDTO } from "@/lib/types";

export default function ChildHomePage() {
  const { data: groups, isLoading } = useGroups();
  const [gateOpen, setGateOpen] = useState(false);

  return (
    <Screen mode="child">
      {/* Header: big rounded title at the right, subtle gear at the left (only door to parent mode). */}
      <header className="flex items-center justify-between px-5 pb-2 pt-5">
        <h1 className="font-display text-[32px] font-extrabold text-ink">{t.appTitle}</h1>
        <button
          onClick={() => setGateOpen(true)}
          aria-label={t.enterParentMode}
          className="grid h-11 w-11 place-items-center rounded-full bg-surface/70 text-muted-2 shadow-soft active:scale-95"
        >
          <Settings className="h-6 w-6" />
        </button>
      </header>

      <Content className="pt-2">
        {isLoading ? (
          <Loading />
        ) : !groups || groups.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-11 w-11" />}
            title={t.emptyNoBooks}
            hint={t.emptyNoBooksHint}
          />
        ) : (
          <div className="grid grid-cols-2 gap-4">
            {groups.map((group) => (
              <GroupTile key={group.id} group={group} />
            ))}
          </div>
        )}
      </Content>

      <InstallPrompt />
      <ParentGate open={gateOpen} onClose={() => setGateOpen(false)} />
    </Screen>
  );
}


function GroupTile({ group }: { group: GroupDTO }) {
  const router = useRouter();
  return (
    <button
      onClick={() => router.push(`/g/${group.id}`)}
      className="group flex flex-col items-center gap-2 active:scale-[0.97]"
    >
      <div
        className="relative flex h-[128px] w-full items-end justify-center overflow-hidden rounded-tile shadow-card"
        style={group.artUrl ? undefined : { backgroundImage: themeGradient(group.theme) }}
      >
        {group.artUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={group.artUrl} alt={group.name} className="absolute inset-0 h-full w-full object-cover" />
        )}
        <span className="relative mb-3 rounded-pill bg-black/25 px-3 py-1 text-[12px] font-bold text-white backdrop-blur-sm">
          <Num>{group.bookCount}</Num> {t.book}
        </span>
      </div>
      <span className="font-display text-[16px] font-bold text-ink">{group.name}</span>
    </button>
  );
}
