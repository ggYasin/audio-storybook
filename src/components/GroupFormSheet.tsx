"use client";

import { useEffect, useState } from "react";
import { clsx } from "clsx";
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
          <p className="mb-2 text-[14px] font-bold text-muted-2">{t.appTitle}</p>
          <div className="grid grid-cols-4 gap-2">
            {GROUP_THEMES.map((th) => (
              <button
                key={th.key}
                onClick={() => setTheme(th.key)}
                className={clsx(
                  "h-14 rounded-[14px] shadow-soft transition",
                  theme === th.key && "ring-2 ring-accent-2 ring-offset-2",
                )}
                style={{ backgroundImage: themeGradient(th.key) }}
                aria-label={th.label}
              />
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
