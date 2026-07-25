"use client";

import { useEffect, useState } from "react";
import { clsx } from "clsx";
import { Check } from "lucide-react";
import { BottomSheet } from "./overlays";
import { CTAButton } from "./ui";
import { TextField, Banner } from "./forms";
import { GROUP_THEMES, themeGradient } from "@/lib/themes";
import { t } from "@/lib/strings";
import type { GroupDTO } from "@/lib/types";

/** Create/edit a group: name + a "world" theme picker. */
export function GroupFormSheet({
  open,
  onClose,
  initial,
  onSubmit,
  saving,
  error,
}: {
  open: boolean;
  onClose: () => void;
  initial?: GroupDTO | null;
  onSubmit: (data: { name: string; theme: string }) => void;
  saving?: boolean;
  error?: string | null;
}) {
  const [name, setName] = useState("");
  const [theme, setTheme] = useState(GROUP_THEMES[0].key);

  useEffect(() => {
    if (open) {
      setName(initial?.name ?? "");
      setTheme(initial?.theme ?? GROUP_THEMES[0].key);
    }
  }, [open, initial]);

  return (
    <BottomSheet open={open} onClose={onClose} title={initial ? t.edit : t.addGroup}>
      <div className="flex flex-col gap-4">
        <TextField
          label={t.groupName}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t.groupName}
          autoFocus
        />
        <div>
          <p className="mb-2 text-[14px] font-bold text-muted-2">حال‌وهوای گروه</p>
          <div className="grid grid-cols-2 gap-3">
            {GROUP_THEMES.map((th) => (
              <button
                type="button"
                key={th.key}
                onClick={() => setTheme(th.key)}
                aria-pressed={theme === th.key}
                className={clsx(
                  "relative flex h-20 items-end overflow-hidden rounded-[16px] p-2.5 text-right text-[12px] font-bold text-white shadow-soft transition active:scale-[0.98]",
                  theme === th.key && "ring-2 ring-accent-2 ring-offset-2",
                )}
                style={{ backgroundImage: themeGradient(th.key) }}
                aria-label={th.label}
              >
                <span className="rounded-pill bg-black/25 px-2 py-1 backdrop-blur-sm">{th.label}</span>
                {theme === th.key && (
                  <span className="absolute left-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-white text-accent-2">
                    <Check className="h-4 w-4" />
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
        {error && <Banner>{error}</Banner>}
        <CTAButton
          onClick={() => name.trim() && onSubmit({ name: name.trim(), theme })}
          loading={saving}
          disabled={!name.trim()}
        >
          {t.save}
        </CTAButton>
      </div>
    </BottomSheet>
  );
}
