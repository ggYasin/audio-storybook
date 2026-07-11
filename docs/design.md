# UI / Visual Design — Storybook Audio App

This document is the design spec: art direction, color/type tokens, the screen inventory, the user flows, and the Persian terminology glossary. It is the source of truth for **how the app looks and reads**, sitting alongside [requirements.md](./requirements.md) (what it must do).

The finalized interactive prototype it's derived from lives at **[design/storybook-design-package.html](./design/storybook-design-package.html)** — a self-contained, self-extracting HTML file (open it in a browser; it unpacks embedded fonts + an interactive prototype). That file is the visual reference; this doc is the implementable summary. When they disagree, treat the prototype's *finalized* screens (the hi-fi set below) as authoritative and update this doc.

## 1. Art direction

Warm pastel storybook. Soft cream backgrounds, rounded shapes, gentle shadows, hand-illustrated cover art per book/group. Cozy and low-stimulation for a bedtime, kid-facing context — not a flat "material" system. Child mode leans playful and image-first; parent mode uses the same palette but calmer and more utilitarian.

Design target device: **phone, 412×915 portrait, RTL.** (The prototype renders scaled phone frames; these are mockups of that target.)

## 2. Color palette

Roles, with the hex values used in the prototype. Treat these as the seed for a token set (`--color-*`), not as literals to scatter through components.

| Role | Hex | Notes |
|---|---|---|
| App background (child) | `#FCF6EC` | warm cream |
| App background (parent) | `#F5F2EB` | slightly cooler/calmer |
| Dark surface (night player / dark) | `#2B2740` | deep indigo |
| Phone frame / hard outline | `#2E2721` | |
| Primary text | `#463B31` | (`#2F2C28` in wireframes) |
| Muted / secondary text | `#9B8E7D`, `#8A7C67` | |
| Primary accent (CTA gradient) | `#F6B36A` → `#EF9A45` | warm orange, used for play button, primary buttons, active states |
| Accent border / on-accent detail | `#B98A2B` | |
| Card / surface | `#FFFFFF` | |
| Soft fills (chips, tags, step dots) | `#EFE4D2`, `#F1E7D6`, `#EADFCB` | |
| Field inset border | `#EEE3D2` | |
| Tag (neutral) | bg `#F1E7D6`, text `#7C6E59` | |
| Tag (danger / delete) | bg `#F7DAD2`, text `#C05A3F` | |

**Group "worlds"** each get their own pastel gradient (used as the group tile and to theme the bookshelf/player behind that group's books):

- قصه‌های شب (night) — indigo `#5A5896` → `#7D7ABE`
- قصه‌های حیوانات (animals) — green `#83B48C` → `#A9CDA0`
- شعرها و ترانه‌ها (songs) — amber `#F1A863` → `#F7C88F`
- ماجراجویی (adventure) — blue `#7CB2D6` → `#A9D2ED`

Book covers use their own accent gradients (coral `#E8836F`→`#F09E86`, indigo, purple `#C9A2CE`→`#DBBCE0`, etc.). Cover/group art is per-content, not a fixed set — these are the sampled defaults.

## 3. Typography

- **Body / all Persian UI text:** **Vazirmatn** (weights 400–800 embedded). This is the workhorse font.
- **Display / headings & playful titles:** **Baloo Bhaijaan 2** (rounded, weights 500–800) — group titles, "پایان", big friendly headings. Its Arabic subset covers Persian glyphs.
- Both fonts must ship with the app so Persian text renders reliably for users in Iran, where common font CDNs can be unreachable.

## 4. Layout & RTL rules (as realized in the design)

These make concrete the general rules in [requirements.md §6](./requirements.md#6-localization--rtl-requirements):

- Entire UI is RTL (`direction: rtl`). Grids and shelves fill **right → left**.
- **Back arrow is mirrored** — it points right (→) in this RTL layout.
- **The seek bar is the deliberate LTR exception:** it is flipped to `direction: ltr`, fills left → right, with **elapsed time on the left and total on the right**. Play/pause/replay glyphs and the transport controls are **not** mirrored; everything around them stays RTL.
- Page turning: **swipe left advances to the next page** (RTL book direction — page 1 is rightmost). "برای ورق زدن بکشید" ("swipe to turn the page").
- All digits shown to the user are Persian numerals — page counter «۳ / ۱۲», durations «۱:۲۰ / ۴:۳۵», step numbers «گام ۱».

## 5. Screen layouts (hi-fi — the finalized look)

This is the finalized hi-fi flow (prototype turn 2) — the target for what to build. Screens have stable IDs (A = child, B = parent, C = shared); use these IDs in code/PRs. Placements are given in RTL terms: **"start" = right, "end" = left.**

### 5.0 Frame anatomy (every screen)

- **Phone frame:** portrait, `direction: rtl`, cream background (child `#FCF6EC` / parent `#F5F2EB`), rounded corners, thick dark bezel (`#2E2721`). Prototype draws it at ~290×625; the real target is 412×915.
- **Status bar** (top, full width, ~30px): forced `direction: ltr`, slightly dimmed. Clock «۹:۴۱» at the left, signal/battery dots at the right.
- **Header row** (directly under status bar): screen title and one action, `space-between`. In RTL the **title sits at the right**; the action (gear on child home, «خروج» on dashboard, «ذخیره» on edit) sits at the **left**. On non-home screens a **circular back button** (`→`, mirrored to point right) takes the right/start slot before the title. Parent headers carry a hairline bottom border (`#E9E2D5`).
- **Content** fills the middle (scrolls when needed).
- **Primary action** is the warm-orange gradient CTA (`.hcta`), usually full-width near the bottom or pinned under the content.

### 5.1 Child mode (A)

**A1 · خانهٔ گروه‌ها (groups home)** — Header: big rounded Baloo title «قصه‌ها» at the right, soft **gear (⚙) at the top-left** (the only door into parent mode). Body: **2-column grid of group "worlds"**, each a rounded ~120px-tall pastel-gradient art tile with a centered title beneath (قصه‌های شب / قصه‌های حیوانات / شعرها و ترانه‌ها / ماجراجویی). Image-first — art dominates, text is secondary.

**A2 · قفسهٔ کتاب (bookshelf)** — Header: back button (right) + group name. Body: **book covers standing upright on wooden shelves**, each shelf a row filling from the **right**, a shelf plank (gradient `#E0BC91→#CBA06F`) with soft shadow beneath each row. Covers are ~54×90px spine-lit gradients with the title at the cover's foot. Covers only — no metadata in child mode.

**A3 · این قصه را کی بخواند؟ (reader picker)** — Header: back + book title. Below it, centered: the **book cover thumbnail** and the prompt «این قصه را کی بخواند؟» in friendly Baloo. Body: a **vertical stack of reader rows** (`.prow`), each = round reader avatar (start/right, ~64px) + «با صدای …» name (fills middle) + circular ▶ preview button (end/left). The selected/first row is highlighted with an orange outline + glow. Shown even for a single reading; ▶ plays a ~1-sec «سلام» voice sample.

**A4 · پخش‌کننده ★ (player)** — the hero screen. Header row: back button (right), a centered chip showing **«۳ / ۱۲»** (page count), and the **reader avatar (left)**. Body: the **page image fills the whole middle**, edge to edge, rounded; a small «صفحهٔ ۳» label in the corner. Bottom control block: an **LTR seek bar** (fills left→right, elapsed «۱:۲۰» at the left, total «۴:۳۵» at the right), then a centered transport row — **speed chip «۱×» (right), big round play ▶ in the center, replay ↻ (left)**. Play/transport glyphs are not mirrored; swipe the page left to advance.

**A4 · پایان قصه (finished)** — Full-bleed soft-gradient celebration: a row of stars, a large round star medallion in the center, «پایان» in big Baloo, then a narrow centered button stack — primary **«↻ دوباره بخوان»** (replay) over secondary **«کتاب‌های دیگر»**. No autoplay-next in v1.

### 5.2 Parent mode (B)

**B0 · ورود والدین (parent gate)** — The child home shows **dimmed/desaturated behind** a bottom sheet that slides up. Sheet (centered stack): round friendly icon, «ورود به حالت والدین», and a **simple arithmetic challenge** — a one-digit + one-digit sum shown as «۳ + ۵ = ؟» with a numeric answer field and a «تأیید» button. A correct answer → dashboard; a wrong answer shows a gentle Persian retry hint; cancel → silently back to child home. This is a casual guard to keep a child out of edit mode, not a security lock.

**B1 · داشبورد (dashboard)** — Calm parent palette, instantly "not the kid's world." Header: «حالت والدین» (right) + **«خروج ✕» chip (left)** → child mode. Body: a «گروه‌ها» label, then **group rows** (`.prow`): small rounded art swatch + name + «۴ کتاب» count on the right side, **«ویرایش» / «حذف» tag-buttons on the left**. A full-width **«＋ افزودن گروه»** CTA. Pinned at the bottom: a two-up row of **«راوی‌ها» | «تنظیمات»** buttons.

**B2 · مدیریت کتاب‌ها (books manage)** — Header: back + group name. Body: **book rows** — cover thumbnail at the right/start, title + «۲ خوانش · ۱۲ صفحه» sub-line in the middle, a chevron «‹» (points left) at the end. Books with no readings are dimmed and flagged «بدون خوانش» in warning color. Full-width **«＋ افزودن کتاب»** CTA at the bottom.

**B3 · ویرایش کتاب (book add/edit)** — Header: back + «ویرایش کتاب» (right), **«ذخیره» chip (left, orange)**. Body (stacked): «نام کتاب» label + text field; a «عکس جلد» row (label + cover thumbnail + «تغییر» tag); then **«صفحه‌ها (۱۲) — کشیدن برای جابه‌جایی»** and a **3-column page grid** where **page ۱ is top-right** (matches the child's RTL reading order), each cell a numbered thumbnail, with a dashed **«＋»** add-cell at the end. Long-press to drag-reorder; ＋ opens the photo sheet (C1).

**B4 · خوانش‌ها (readings list)** — Header: back + «… — خوانش‌ها». Body: **reading rows**, each = reader avatar (right) + «با صدای …» + «۴:۳۵ · ۱۲ صفحه» sub-line + a small ▶ inline-preview, with a full-width chip row underneath: **«زمان صفحه‌ها» · «برش صدا» · «حذف»**. Full-width **«＋ افزودن خوانش»** CTA launches the 5-step flow (B5).

### 5.3 Add-reading flow (B5) — 5 steps, step ۱ on the right

Every step shows a **step-dot rail** under the header that runs **RTL (۱ rightmost)**: done steps filled/checked, current step orange, pending steps muted.

1. **گام ۱ · انتخاب راوی** — 2-column grid of large round reader avatars with names, plus a dashed **«＋ راوی جدید»** cell (opens the B7 profile sheet, returns here).
2. **گام ۲ · منبع صدا** — two big stacked choice cards centered: primary **«ضبط صدای جدید»** (record) over **«انتخاب فایل صوتی»** (import). Import skips step ۳ → jumps to trim.
3. **گام ۳ · ضبط + برچسب زنده** — Header shows **«صفحهٔ ۴ از ۱۲»** chip (right) and a pulsing red REC dot + running timer «۱:۲۴» (left). The **current page image fills the middle** (the text the parent reads aloud). Bottom: a **jumbo «صفحهٔ بعد ←»** CTA (arrow points left = forward) tapped on each page turn to capture a live timestamp, with small pause/stop controls under it.
4. **گام ۴ · برش صدا (trim)** — Centered: an **LTR waveform** with two orange trim handles; a «شروع ۰:۰۳» / «پایان ۴:۳۸» readout; a small «▶ پیش‌نمایش» button; then **«ذخیره» / «انصراف»**. Kept LTR to match the player. **Trimming the start auto-shifts all page sync points.**
5. **گام ۵ · زمان صفحه‌ها (timestamp editor)** — The current page fills the middle («صفحهٔ ۴ (فعلی)»). Below: a **horizontal RTL thumbnail rail** (page ۱ at the right) where stamped pages carry a ✓ badge, pending pages are dimmed, and the selected page has an orange inset ring; an **LTR scrub bar** + ▶ + time readout; and a full-width **«ثبت زمان این صفحه»** CTA. Gaps are allowed but warned about.

### 5.4 Support & shared (B6–B8, C)

**B6/B7 · راوی‌ها (reader profiles)** — Header: back + «راوی‌ها». List of profile rows (avatar + name + «ویرایش»/«حذف»), a **«＋ افزودن راوی»** CTA. **B7 (edit) is a bottom sheet, not a screen**: a name field + avatar with a «تغییر عکس» button. Deleting a profile that still has readings is blocked with an explanation.

**B8 · تنظیمات (settings)** — Header: «تنظیمات». A stacked list of settings rows (e.g. account/sign-out), with a **«خروج از حساب»** action that signs the app out. App version «نسخهٔ ۱٫۰» centered at the bottom.

**C1 · photo sheet** — a reusable **bottom sheet** offering «گرفتن عکس» (camera) / «انتخاب از گالری» (gallery); reused for cover, pages, and profile photos.

**C2 · confirm dialog** — centered modal over a dimmed screen; names exactly what's lost, e.g. «حذف کتاب؟ — «خرگوش کوچولو» و هر ۲ خوانش آن برای همیشه حذف می‌شود.» Buttons are **RTL-mirrored so the destructive «حذف» sits at the left end**, «انصراف» to its right.

**C3 · حالت خالی (empty state, child)** — Header like A1 (title + gear). Centered: a soft round illustration, «هنوز کتابی نیست», and a gentle nudge «از حالت والدین (⚙) اولین کتاب را بسازید». Parent-mode empties reuse the pattern with an inline add button.

## 6. Key interactions

- **Parent entry** is a mode switch guarded by a simple arithmetic challenge («۳ + ۵ = ؟») — reached only via the subtle gear on A1, keeping it out of a child's casual path.
- **Simulated playback drives page turns** in the prototype — the real player advances the page image at each stored sync point, and manual swipe jumps audio to that page.
- **Reader-first playback:** the child picks *who reads* (a face), not a filename — the reader profile is the front-and-center identity of a reading.

## 7. Persian terminology glossary (source of truth)

This is the glossary referenced by [requirements.md §6](./requirements.md#6-localization--rtl-requirements). English is the code/DB identifier; Persian is the only string shown to users. Do not introduce alternative translations for these.

| Concept (code/DB) | Persian UI term |
|---|---|
| Group | گروه |
| Book | کتاب |
| Reading | خوانش («با صدای …») |
| Reader profile | راوی |
| Child mode | حالت کودک |
| Parent mode | حالت والدین |
| Groups home | خانهٔ گروه‌ها / قصه‌ها |
| Bookshelf | قفسهٔ کتاب |
| Player | پخش‌کننده |
| Add group / book / reading / reader | افزودن گروه / کتاب / خوانش / راوی |
| Edit | ویرایش · Delete | حذف · Cancel | انصراف · Change | تغییر |
| Cover photo | عکس جلد · Pages | صفحه‌ها · Description | توضیحات · Name | نام |
| Choose from gallery / Take photo | انتخاب از گالری / گرفتن عکس |
| Audio source | منبع صدا · Record new audio | ضبط صدای جدید · Choose audio file | انتخاب فایل صوتی |
| Live tagging | برچسب زنده · Next page | صفحهٔ بعد · Trim audio | برش صدا · Preview | پیش‌نمایش |
| Set time for this page | ثبت زمان این صفحه · Start / End | شروع / پایان |
| Settings | تنظیمات · Exit | خروج · Sign out | خروج از حساب |
| Parent gate prompt | «۳ + ۵ = ؟» · Confirm | تأیید |
| The End / Read again / Other books | پایان / دوباره بخوان / کتاب‌های دیگر |
| Who reads this story? | این قصه را کی بخواند؟ · Dad/Mom/Grandma | بابا / مامان / مامان‌بزرگ |
| Empty: no books yet | هنوز کتابی نیست |

(Sample content names used in mockups — خرگوش کوچولو, شب‌بخیر ماه, قصه‌های شب — are placeholders, not fixed strings.)
