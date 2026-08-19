# UI / Visual Design — Storybook Audio App

This is the spread-first visual and interaction spec. It supersedes the original portrait
prototype while retaining its warm Persian storybook identity. Product invariants live in
[requirements.md](./requirements.md).

## 1. Art direction and target devices

Warm pastel storybook: cream paper, rounded silhouettes, gentle depth, and low-stimulation night
surfaces. Child mode is image-first and playful; parent mode is calm, information-dense, and
task-oriented without feeling like an admin panel.

- **Child target:** phone/tablet landscape only, from roughly 640×360 through large tablets.
- **Book target:** a centered open-book canvas at `1.94 / 1`, fitted inside safe-area-aware bounds.
- **Parent target:** adaptive portrait or landscape phone/tablet/desktop; camera work may rotate.
- All screens use semantic RTL. Physical image cropping and technical audio controls explicitly opt
  out when their coordinate system must remain LTR.

## 2. Design tokens

| Role | Value |
|---|---|
| Child paper | `#FCF6EC` |
| Parent paper | `#F5F2EB` |
| Night reader | `#2B2740` / `#242036` |
| Primary ink | `#463B31` |
| Muted ink | `#9B8E7D`, `#8A7C67` |
| Primary CTA | `#F6B36A → #EF9A45` |
| Surface | `#FFFFFF` |
| Quiet fills | `#EFE4D2`, `#F1E7D6`, `#EADFCB` |
| Danger | bg `#F7DAD2`, text `#C05A3F` |
| Ready | emerald 50/700 family |
| Needs review | amber 50/800 family |

Group worlds keep their pastel gradients: night indigo, animals green, songs amber, adventure blue.
All colors must retain readable foreground contrast; status is never communicated by color alone.

## 3. Typography and density

- **Vazirmatn** is the body/UI family, weights 400–800.
- **Baloo Bhaijaan 2** is reserved for playful child headings and celebratory moments.
- Both fonts ship locally. Persian numerals are presentation-only; stored numbers remain ASCII.
- Child controls use larger type and 48–56 px targets. Parent controls use a minimum 44–48 px
  target even when their visual icon is smaller.

## 4. Global RTL, motion, and accessibility rules

- Start is right and end is left. Back points right. Advancing a Persian book is a physical
  left-to-right drag; the left edge button advances and the right edge button goes back.
- Audio timelines are `dir=ltr`: elapsed at left, total at right, progress fills left-to-right.
- Page folds last about 720 ms with a restrained paper shadow. Audio pauses during a manual fold and
  resumes after settlement. `prefers-reduced-motion` uses a short static spread transition.
- The reader must never be CSS-rotated. A real viewport lock is requested; portrait fallback is an
  accessible blocking dialog, so coordinates, safe areas, and assistive technology agree.
- Dialogs have a named title, focus trap/restore, Escape behavior, and inert background. Drag-only
  tasks also expose buttons and keyboard arrows. Status/error text uses live regions where useful.

## 5. Child screens

### A1 — قصه‌ها

A compact landscape header contains the Baloo title and the parent gear. Content is a horizontal
set of large themed world cards. If an unfinished, current story exists, a visually distinct
continue card shows its cover, narrator, and progress. Draft groups/books never appear.

### A2 — قفسهٔ کتاب

The group gradient forms a shallow hero header. Covers stand on a horizontal wooden shelf and snap
under touch; no management metadata competes with recognition. The viewport stays vertically
stable to avoid accidental scrolling while a child explores.

### A3 — انتخاب راوی

The cover/title occupies one column and narrator choices occupy the other. More than one ready
narrator produces large face-first cards with separate preview and start controls. Exactly one
validated narrator opens the reader directly. Loading remains visible while stable cues are
validated; invalid/stale readings are never offered.

### A4 — کتاب و پخش

The open book dominates the viewport on a deep indigo canvas.

- The canvas always fits a `1.94:1` spread without distortion.
- Single mode places the ordered right and left page images in separate leaves; an explicit or
  automatic blank looks like quiet unprinted paper.
- Double mode decodes one wide rendition and clips its physical right and left halves into the two
  foldable leaves, avoiding duplicate assets and seams.
- A subtle center gutter and edge shadow give depth without obscuring scanned text.
- Top chrome: back, title/narrator, spread counter, narrator avatar.
- Side chrome: previous/next 52×72 px edge buttons.
- Bottom chrome: LTR seek bar, sleep timer, 10-second replay, large play/pause, speed, and numbered
  spread rail. It fades after three seconds of playback and returns on interaction.
- Completion replaces the reader with a calm night celebration and replay/other-books actions.

The reader also provides friendly unavailable, image retry, and audio retry states. No partially
published or stale-layout content is rendered even through a direct URL.

## 6. Parent screens

### B0/B1 — parent gate and library

The arithmetic gate is a bottom sheet over the child home. The parent library uses the calmer paper
surface, responsive story cards, utilities for groups/readers/settings, and one clear «افزودن قصه»
action. Creating a book asks:

- «هر صفحه جداگانه» — two photos become right/left leaves and blanks can adjust alignment.
- «دو صفحه با هم» — one wide photo becomes one open spread and folds at its gutter.

Each option is a visual radio card; explanatory copy states that the mode locks after first import.

### B3 — book workspace and spread composer

On wide screens a sticky metadata/cover column sits beside the authoring workspace; narrow screens
stack naturally. The workspace begins with a readiness card: current visibility, spread/audio/timing
checks, canonical preview, and explicit publish.

Page authoring is a WYSIWYG spread composer:

- cards are `2:1`, labeled «ورق N», and show exactly the right/left or full image composition;
- full images use `object-contain`, never crop page text;
- each non-padding item exposes move-before, drag handle, move-after, re-edit, delete, and (single
  mode) blank-before/blank-after controls;
- automatic padding is visible but immutable; explicit blanks are visibly different and editable;
- mutation conflicts restore the server version and explain how to retry.

Reading cards show narrator, duration, spread count, and either «آمادهٔ کودک» or «نیازمند بازبینی
زمان‌ها». Structural page changes immediately return the book to draft and update that state.

### B5 — narration flow

A three-stage rail replaces the old five-screen wizard:

1. Choose/create narrator and record live or import audio.
2. Listen/review; automatic loudness and noise reduction are on by default. Optional tools expand
   inline for trim and per-spread timing. The same canonical spread renderer appears here.
3. Encode/upload with progress, then show a clear saved state with routes back to the book/readings.

The timing editor has one row/thumbnail per spread, an LTR scrubber, suggested orphan cues after
layout edits, and explicit save-as-draft vs save-and-ready language.

## 7. Capture studio

The scan studio is a dedicated route rather than the generic cover/avatar photo sheet.

### Capture surface

- Header states the fixed capture mode and explains the expected photograph.
- «دوربین زنده» opens a full camera surface with page guide, quality coaching, steadiness countdown,
  auto/manual shutter, flash/camera controls when supported, and gallery fallback.
- «گالری» accepts a batch. Cards preserve import order and show preview, warning, processing/upload
  state, progress, retry, reorder, edit, and remove.
- A fixed footer summarizes ready/pending work and keeps the primary upload action reachable.

### Crop and enhance editor

Full-screen dark editor with a focused image stage and two tabs:

- **برش و زاویه:** auto-detected quadrilateral, four ≥54 px corner handles with drag loupe, rotate,
  re-detect, full-frame fallback, and an adjustable projected gutter for double-spread capture.
- **بهبود تصویر:** original, automatic, color, clear, and B&W chips; intensity; deterministic
  preview; press-and-hold before comparison.
- Header contains close/title/confirm. Footer contains contextual guidance, undo/redo, warnings, and
  ready status. Saved-page re-edit opens directly into this editor from the retained original.

## 8. Shared states

- Empty states explain the single next action without dead ends.
- Confirm dialogs name what is being changed/deleted; destructive action is visually distinct.
- Offline badges distinguish available, downloading, retryable, and stale packages.
- A revision conflict never silently overwrites: keep local scan drafts, fetch the current book, and
  ask the parent to review order before retrying.
- Image failure preserves the book frame and offers retry; audio failure preserves navigation and
  offers retry. Loading skeletons/spinners do not expose unvalidated child content.

## 9. Platform administration

The `/admin` control plane retains the parent paper palette but uses a denser, summary-first layout
for platform operators. It is responsive RTL and clearly distinct from tenant authoring.

- The default view leads with current tenant/member/content/storage KPIs, then actionable risks
  (suspensions, quota pressure, denied/failed security events), followed by recent tenants and audit.
- Tenant and user directories support server-side search, meaningful filters, sort, pagination,
  loading/empty/error/retry states, and mobile cards plus desktop tables.
- Tenant detail groups lifecycle and plan, quota meters, members, pending invitations, sessions,
  usage history, and tenant-filtered audit. Destructive controls name their target and require a
  focused confirmation.
- Invitation and reset links appear once in a copy-safe box. The interface warns the operator to
  transfer them through a trusted channel.
- Impersonation has a persistent high-contrast warning above every surface, expires after fifteen
  minutes, disables credential/platform changes, purges tenant caches on both transitions, and has
  a one-click exit.
- Tenant administrators receive a smaller member/invitation surface in parent settings; plan,
  quota, global user, and tenant-lifecycle controls remain platform-only.

## 10. Persian terminology glossary

| Concept | Persian UI term |
|---|---|
| Group / Book | گروه / کتاب |
| Reading / Narrator | خوانش / راوی («با صدای …») |
| Child / Parent mode | حالت کودک / حالت والدین |
| Spread / pages | ورق یا نمای دوصفحه‌ای / صفحه‌ها |
| Single-page photo | عکسِ تک‌صفحه / هر صفحه جداگانه |
| Double-spread photo | عکسِ دوصفحه‌ای / دو صفحه با هم |
| Alignment blank | صفحهٔ خالی |
| Scan and add | اسکن و افزودن |
| Crop and perspective | برش و زاویه |
| Enhance image | بهبود تصویر |
| Gutter | خط عطف |
| Child preview | پیش‌نمایش کودک |
| Publish to child | انتشار برای کودک |
| Needs timing review | نیازمند بازبینی زمان‌ها |
| Ready for child | آمادهٔ کودک |
| Trim/enhance audio | برش و بهبود صدا |
| Spread timing | زمان ورق‌ها |
| Play / pause / retry | پخش / مکث / تلاش دوباره |
| The end / replay / other books | پایان قصه / دوباره / کتاب‌های دیگر |

Sample story/group names in fixtures are placeholders, not product strings.
