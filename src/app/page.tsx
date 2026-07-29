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
  type AppOrientation,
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
  const [orientation, setOrientation] = useState<AppOrientation>("portrait");
  const landscape = orientation === "landscape";
  const visibleGroups =
    groups?.filter((group) => (group.readyBookCount ?? group.bookCount) > 0) ?? [];

  return (
    <Screen
      mode="child"
      orientation={orientation}
      onOrientationChange={setOrientation}
      className="overflow-hidden"
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-64 overflow-hidden"
        aria-hidden="true"
      >
        <div className="absolute -right-20 -top-28 h-72 w-72 rounded-full bg-[#f8dba7]/40 blur-2xl" />
        <div className="absolute -left-12 top-16 h-44 w-44 rounded-full bg-[#d9c9e8]/35 blur-2xl" />
      </div>

      <header
        className={clsx(
          "relative mx-auto flex w-full max-w-[1280px] items-center justify-between px-4 sm:px-6 md:px-8",
          landscape ? "pb-2 pt-2" : "pb-3 pt-5 md:pb-5 md:pt-7",
        )}
      >
        <div>
          <div className="mb-0.5 flex items-center gap-2 text-accent-2">
            <Sparkles className="h-4 w-4 md:h-5 md:w-5" aria-hidden="true" />
            <span className="text-xs font-bold md:text-sm">وقتِ قصه‌ست</span>
          </div>
          <h1
            className={clsx(
              "font-display font-extrabold leading-none text-ink",
              landscape ? "text-[28px]" : "text-[34px] sm:text-[40px] md:text-[48px]",
            )}
          >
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

      <Content className="relative px-4 pb-10 sm:px-6 md:px-8">
        <div className="mx-auto w-full max-w-[1280px]">
          {isLoading ? (
            <Loading />
          ) : visibleGroups.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-11 w-11" />}
              title={t.emptyNoBooks}
              hint={t.emptyNoBooksHint}
            />
          ) : (
            <>
              {continueStory && <ContinueCard story={continueStory} compact={landscape} />}

              <div className={clsx("mt-2 flex items-end justify-between", landscape ? "mb-2" : "mb-4 md:mb-6")}>
                <div>
                  <h2 className="font-display text-xl font-extrabold text-ink md:text-2xl">
                    کجا قصه بخونیم؟
                  </h2>
                  <p className="mt-0.5 text-sm text-muted-2 md:text-base">
                    یک دنیای قصه انتخاب کن
                  </p>
                </div>
                <Sparkles
                  className="mb-1 h-6 w-6 text-accent/80 md:h-8 md:w-8"
                  aria-hidden="true"
                />
              </div>

              <div
                className={clsx("grid", landscape ? "gap-3" : "gap-3.5 sm:gap-5 lg:gap-6")}
                style={{
                  gridTemplateColumns: `repeat(${landscape ? Math.min(4, visibleGroups.length) : 2}, minmax(0, 1fr))`,
                }}
              >
                {visibleGroups.map((group) => (
                  <GroupTile key={group.id} group={group} compact={landscape} />
                ))}
              </div>
            </>
          )}
        </div>
      </Content>

      <ParentGate open={gateOpen} onClose={() => setGateOpen(false)} />
    </Screen>
  );
}

function ContinueCard({ story, compact }: { story: ContinueStoryDTO; compact: boolean }) {
  const router = useRouter();
  const progress = Math.max(
    4,
    Math.min(100, (story.positionSec / Math.max(story.durationSec, 1)) * 100),
  );

  return (
    <button
      type="button"
      onClick={() => router.push(`/b/${story.bookId}/r/${story.readingId}`)}
      className={clsx(
        "group relative flex w-full items-center overflow-hidden text-right text-white shadow-[0_18px_40px_-24px_rgba(60,48,86,0.85)] transition-transform active:scale-[0.99] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/60",
        compact
          ? "mb-3 min-h-24 gap-3 rounded-[22px] p-3 md:mb-3 md:min-h-0!"
          : "mb-7 gap-4 rounded-[28px] p-4 sm:gap-6 sm:p-5 md:mb-9 md:min-h-[190px] md:rounded-[34px] md:px-8",
      )}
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
        className={clsx("relative z-10 shrink-0", compact ? "w-14" : "w-[78px] sm:w-[96px] md:w-[112px]")}
        coverClassName="rounded-[11px] shadow-[0_16px_30px_-14px_rgba(28,22,38,0.75)] md:rounded-[15px]"
      />
      <div className="relative min-w-0 flex-1">
        <span className="text-xs font-bold text-white/70 md:text-sm">ادامه‌ی قصه</span>
        <h2 className="mt-0.5 truncate font-display text-xl font-extrabold md:text-[30px]">
          {story.bookName}
        </h2>
        <p className="mt-0.5 truncate text-xs text-white/70 md:text-base">
          {t.withVoiceOf(story.readerName)}
        </p>
        <div className="mt-3 h-1.5 max-w-md overflow-hidden rounded-full bg-white/20 md:h-2">
          <div
            className="h-full rounded-full bg-white/85 motion-safe:transition-[width]"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
      <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white text-accent-2 shadow-lg transition-transform group-active:scale-95 md:h-16 md:w-16">
        <Play className="h-6 w-6 translate-x-[-1px] md:h-8 md:w-8" fill="currentColor" />
      </span>
    </button>
  );
}

function GroupTile({ group, compact }: { group: GroupDTO; compact: boolean }) {
  const router = useRouter();
  const Icon = WORLD_ICONS[group.theme] ?? BookOpen;
  const theme = getTheme(group.theme);

  return (
    <button
      type="button"
      onClick={() => router.push(`/g/${group.id}`)}
      aria-label={group.name}
      className="group min-w-0 text-right outline-none transition-transform duration-200 active:scale-[0.98] focus-visible:rounded-[28px] focus-visible:ring-4 focus-visible:ring-accent/50"
    >
      <div
        className={clsx(
          "relative overflow-hidden shadow-[0_15px_34px_-20px_rgba(70,59,49,0.65)]",
          compact
            ? "aspect-[1.6/1] rounded-[20px] md:min-h-0!"
            : "aspect-[1.15/1] rounded-[24px] sm:aspect-[1.35/1] sm:rounded-[28px] md:aspect-[1.3/1] md:min-h-[190px]",
        )}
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
