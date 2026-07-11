/**
 * Group "world" gradients + book cover accent gradients (docs/design.md §2).
 * Themes are referenced by key on the Group record; cover accents are derived per book id.
 */

export type GroupTheme = {
  key: string;
  label: string; // sample label — actual group names come from data
  from: string;
  to: string;
};

export const GROUP_THEMES: GroupTheme[] = [
  { key: "night", label: "قصه‌های شب", from: "#5A5896", to: "#7D7ABE" },
  { key: "animals", label: "قصه‌های حیوانات", from: "#83B48C", to: "#A9CDA0" },
  { key: "songs", label: "شعرها و ترانه‌ها", from: "#F1A863", to: "#F7C88F" },
  { key: "adventure", label: "ماجراجویی", from: "#7CB2D6", to: "#A9D2ED" },
];

export const DEFAULT_THEME_KEY = "night";

export function getTheme(key: string | null | undefined): GroupTheme {
  return GROUP_THEMES.find((theme) => theme.key === key) ?? GROUP_THEMES[0];
}

export function themeGradient(key: string | null | undefined): string {
  const theme = getTheme(key);
  return `linear-gradient(150deg, ${theme.from}, ${theme.to})`;
}

// Book cover accent gradients (sampled defaults from design.md §2). Assigned deterministically
// by a stable hash of the book id so a given book always keeps the same spine color.
const COVER_GRADIENTS: Array<[string, string]> = [
  ["#E8836F", "#F09E86"], // coral
  ["#5A5896", "#7D7ABE"], // indigo
  ["#C9A2CE", "#DBBCE0"], // purple
  ["#83B48C", "#A9CDA0"], // green
  ["#7CB2D6", "#A9D2ED"], // blue
  ["#F1A863", "#F7C88F"], // amber
];

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

export function coverGradient(bookId: string): string {
  const [from, to] = COVER_GRADIENTS[hashString(bookId) % COVER_GRADIENTS.length];
  return `linear-gradient(160deg, ${from}, ${to})`;
}
