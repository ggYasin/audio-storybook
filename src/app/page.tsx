"use client";

import { useState, type ComponentType } from "react";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Compass,
  MoonStar,
  Music2,
  PawPrint,
  Play,
  Settings,
  Sparkles,
} from "lucide-react";
import { clsx } from "clsx";
import {
  Screen,
  Content,
  Loading,
} from "@/components/ui";
import { EmptyState } from "@/components/overlays";
import { BookCover } from "@/components/BookCover";
import { ParentGate } from "@/components/ParentGate";
import { useContinueStory, useGroups } from "@/lib/hooks";
import { getTheme, themeGradient } from "@/lib/themes";
import { t } from "@/lib/strings";
import type { ContinueStoryDTO, GroupDTO } from "@/lib/types";

type WorldIcon = ComponentType<{ className?: string; strokeWidth?: number }>;

const WORLD_ICONS: Record<string, WorldIcon> = {
  night: MoonStar,
  animals: PawPrint,
  songs: Music2,
  adventure: Compass,
};

export default function ChildHomePage() {
  const { data: groups, isLoading } = useGroups();
  const { data: continueStory } = useContinueStory();
  const [gateOpen, setGateOpen] = useState(false);
  const visibleGroups =
    groups?.filter((group) => (group.readyBookCount ?? group.bookCount) > 0) ?? [];

  return (
    <Screen mode="child" className="overflow-hidden">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-64 overflow-hidden"
        aria-hidden="true"
      >
        <div className="absolute -right-20 -top-28 h-72 w-72 rounded-full bg-[#f8dba7]/40 blur-2xl" />
        <div className="absolute -left-12 top-16 h-44 w-44 rounded-full bg-[#d9c9e8]/35 blur-2xl" />
      </div>

      <header className="relative mx-auto flex w-full max-w-[1380px] items-center justify-between px-4 pb-2 pt-2 sm:px-6 md:px-8">
        <div>
          <div className="mb-0.5 flex items-center gap-2 text-accent-2">
            <Sparkles className="h-4 w-4 md:h-5 md:w-5" aria-hidden="true" />
            <span className="text-xs font-bold md:text-sm">وقتِ قصه‌ست</span>
          </div>
          <h1 className="font-display text-[28px] font-extrabold leading-none text-ink sm:text-[32px] md:text-[38px]">
            {t.appTitle}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setGateOpen(true)}
          aria-label={t.enterParentMode}
          className="grid h-12 w-12 place-items-center rounded-full border border-white/70 bg-white/75 text-muted-2 shadow-soft backdrop-blur-md transition-transform active:scale-95 md:h-14 md:w-14"
        >
          <Settings className="h-6 w-6 md:h-7 md:w-7" />
        </button>
      </header>

      <Content className="relative overflow-y-hidden px-4 pb-4 sm:px-6 md:px-8">
        <div className="mx-auto flex h-full w-full max-w-[1380px] min-w-0 flex-col">
          {isLoading ? (
            <Loading />
          ) : visibleGroups.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-11 w-11" />}
              title={t.emptyNoBooks}
              hint={t.emptyNoBooksHint}
            />
          ) : (
            <div className={clsx("grid min-h-0 flex-1 gap-4", continueStory && "grid-cols-[minmax(13rem,0.72fr)_minmax(0,1.7fr)]")}>
              {continueStory && <ContinueCard story={continueStory} />}
              <section className="flex min-h-0 min-w-0 flex-col rounded-[26px] border border-white/70 bg-white/42 p-3 backdrop-blur-sm sm:p-4">
                <div className="mb-2 flex items-center justify-between px-1">
                  <div>
                    <h2 className="font-display text-xl font-extrabold text-ink md:text-2xl">کجا قصه بخونیم؟</h2>
                    <p className="text-xs text-muted-2 md:text-sm">یک دنیای قصه انتخاب کن</p>
                  </div>
                  <Sparkles className="h-6 w-6 text-accent/80" aria-hidden="true" />
                </div>
                <div className="no-scrollbar flex min-h-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto pb-1">
                  {visibleGroups.map((group) => (
                    <GroupTile key={group.id} group={group} />
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      </Content>

      <ParentGate open={gateOpen} onClose={() => setGateOpen(false)} />
    </Screen>
  );
}

function ContinueCard({ story }: { story: ContinueStoryDTO }) {
  const router = useRouter();
  const progress = Math.max(
    4,
    Math.min(100, (story.positionSec / Math.max(story.durationSec, 1)) * 100),
  );

  return (
    <button
      type="button"
      onClick={() => router.push(`/b/${story.bookId}/r/${story.readingId}`)}
      className="group relative flex h-full min-h-0 w-full flex-col items-center justify-center gap-2 overflow-hidden rounded-[26px] p-3 text-center text-white shadow-[0_18px_40px_-24px_rgba(60,48,86,0.85)] transition-transform active:scale-[0.99] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/60 sm:p-4"
      style={{ backgroundImage: themeGradient(story.groupTheme) }}
      aria-label={`ادامهٔ قصهٔ ${story.bookName}`}
    >
      <div
        className="absolute -left-12 -top-16 h-52 w-52 rounded-full bg-white/12"
        aria-hidden="true"
      />
      <Sparkles
        className="absolute left-[34%] top-5 h-5 w-5 text-white/35 md:h-7 md:w-7"
        aria-hidden="true"
      />

      <BookCover
        id={story.bookId}
        name={story.bookName}
        coverUrl={story.coverUrl}
        fluid
        className="relative z-10 w-[62px] shrink-0 sm:w-[76px] md:w-[92px]"
        coverClassName="rounded-[11px] shadow-[0_16px_30px_-14px_rgba(28,22,38,0.75)] md:rounded-[15px]"
      />
      <div className="relative min-w-0 w-full">
        <span className="text-xs font-bold text-white/70 md:text-sm">ادامه‌ی قصه</span>
        <h2 className="truncate font-display text-xl font-extrabold md:text-[26px]">
          {story.bookName}
        </h2>
        <p className="mt-0.5 truncate text-xs text-white/70 md:text-base">
          {t.withVoiceOf(story.readerName)}
        </p>
        <div className="mx-auto mt-2 h-1.5 w-[85%] overflow-hidden rounded-full bg-white/20 md:h-2">
          <div
            className="h-full rounded-full bg-white/85 motion-safe:transition-[width]"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
      <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-accent-2 shadow-lg transition-transform group-active:scale-95 md:h-13 md:w-13">
        <Play className="h-6 w-6 -translate-x-px" fill="currentColor" />
      </span>
    </button>
  );
}

function GroupTile({ group }: { group: GroupDTO }) {
  const router = useRouter();
  const Icon = WORLD_ICONS[group.theme] ?? BookOpen;
  const theme = getTheme(group.theme);

  return (
    <button
      type="button"
      onClick={() => router.push(`/g/${group.id}`)}
      aria-label={group.name}
      className="group min-w-[12rem] flex-[0_0_clamp(12rem,32vw,21rem)] snap-start text-right outline-none transition-transform duration-200 active:scale-[0.98] focus-visible:rounded-[28px] focus-visible:ring-4 focus-visible:ring-accent/50"
    >
      <div
        className="relative h-full min-h-[8rem] overflow-hidden rounded-[22px] shadow-[0_15px_34px_-20px_rgba(70,59,49,0.65)]"
        style={{ backgroundImage: themeGradient(group.theme) }}
      >
        {group.artUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={group.artUrl}
            alt=""
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <WorldIllustration Icon={Icon} theme={group.theme} />
        )}

        <div
          className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/0 to-white/10"
          aria-hidden="true"
        />
        <div
          className="absolute inset-x-5 bottom-12 h-3 rounded-[50%] bg-black/10 blur-md"
          aria-hidden="true"
        />
        <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-3.5 sm:p-4 md:p-5">
          <span className="min-w-0 font-display text-[17px] font-extrabold leading-tight text-white drop-shadow-sm sm:text-xl md:text-[24px]">
            {group.name}
          </span>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/20 text-white backdrop-blur-sm md:h-10 md:w-10">
            <Sparkles className="h-4 w-4 md:h-5 md:w-5" aria-hidden="true" />
          </span>
        </div>
      </div>
      <span className="sr-only">
        {theme.label}
      </span>
    </button>
  );
}

function WorldIllustration({ Icon, theme }: { Icon: WorldIcon; theme: string }) {
  return (
    <div className="absolute inset-0" aria-hidden="true">
      <div className="absolute -left-[12%] -top-[28%] h-[72%] w-[72%] rounded-full bg-white/15" />
      <div className="absolute right-[8%] top-[10%] h-3 w-3 rounded-full bg-white/45 sm:h-4 sm:w-4" />
      <div className="absolute left-[18%] top-[18%] h-2 w-2 rounded-full bg-white/55" />
      <Sparkles className="absolute left-[10%] top-[42%] h-5 w-5 text-white/45 sm:h-6 sm:w-6" />
      <div className="absolute bottom-[17%] right-[8%] grid h-[58%] w-[58%] place-items-center rounded-full border border-white/20 bg-white/18 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] backdrop-blur-[2px]">
        <Icon
          className="h-[54%] w-[54%] text-white drop-shadow-sm"
          strokeWidth={theme === "animals" ? 2.2 : 1.8}
        />
      </div>
      <div className="absolute -bottom-[16%] -right-[8%] h-[38%] w-[118%] rounded-[50%] bg-white/13" />
    </div>
  );
}
