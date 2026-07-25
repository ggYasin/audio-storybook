/**
 * Persian presentation-layer helpers. Per requirements.md §6: every user-facing digit renders
 * as a Persian numeral. Conversion happens ONLY at the presentation layer — data stays ASCII.
 */

const FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

/** Convert every ASCII digit in a string/number to its Persian numeral. */
export function toFa(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => FA_DIGITS[Number(d)]);
}

/** Convert Persian (and Arabic-Indic) digits back to ASCII — for parsing user input. */
export function toEnDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

/** Format seconds as a Persian-digit clock, e.g. 275 → «۴:۳۵», 3725 → «۱:۰۲:۰۵». */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  const base = hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`;
  return toFa(base);
}

/** Page counter «۳ / ۱۲» (current is 1-based). */
export function formatPageCounter(current: number, total: number): string {
  return `${toFa(current)} / ${toFa(total)}`;
}

/** «۴ کتاب», «۲ خوانش», «۱۲ صفحه» style count labels. */
export function formatCount(n: number, unit: "book" | "reading" | "page"): string {
  const word = unit === "book" ? "کتاب" : unit === "reading" ? "خوانش" : "صفحه";
  return `${toFa(n)} ${word}`;
}

/** Format bytes into Persian human-readable units (e.g. «۱۲٫۵ مگابایت»). */
export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return toFa("0 بایت");
  const units = ["بایت", "کیلوبایت", "مگابایت", "گیگابایت"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = (bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1);
  return `${toFa(val.replace(".", "٫"))} ${units[i]}`;
}

